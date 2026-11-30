#!/usr/bin/env bash
set -euo pipefail

SITE_DIR="$(cd "$(dirname "$0")" && pwd)"
FW_DIR="$SITE_DIR/firmware"
MANIFEST_DIR="$SITE_DIR/manifests"

H2S_REPO="hobbyiot/LoRa-Nodes"
H3S_REPO="hobbyiot/H3S-Dev-V1"

echo "Fetching latest releases..."
H2S_TAG=$(gh release list --repo "$H2S_REPO" --limit 1 --json tagName -q '.[0].tagName')
H3S_TAG=$(gh release list --repo "$H3S_REPO" --limit 1 --json tagName -q '.[0].tagName')

if [ -z "$H2S_TAG" ] && [ -z "$H3S_TAG" ]; then
  echo "No releases found." >&2
  exit 1
fi

mkdir -p "$FW_DIR"

# Extract boot files from a factory binary.
# ESP32:    factory starts at flash 0x0, bootloader at 0x1000
# ESP32-S3: factory starts at flash 0x0, bootloader at 0x0
extract_boot_files() {
  local factory="$1" prefix="$2" chip="$3"

  local bl_off bl_len
  if [ "$chip" = "ESP32-S3" ]; then
    bl_off=0; bl_len=$((0x8000))
  else
    bl_off=$((0x1000)); bl_len=$((0x7000))
  fi

  dd if="$factory" of="$FW_DIR/${prefix}-bootloader.bin" \
     bs=1 skip=$bl_off count=$bl_len 2>/dev/null
  dd if="$factory" of="$FW_DIR/${prefix}-partitions.bin" \
     bs=1 skip=$((0x8000)) count=$((0x1000)) 2>/dev/null
  dd if="$factory" of="$FW_DIR/${prefix}-boot_app0.bin" \
     bs=1 skip=$((0xE000)) count=$((0x2000)) 2>/dev/null
  echo "  Extracted boot files for $prefix."
}

update_board() {
  local repo="$1" tag="$2" prefix="$3" chip="$4" manifest_prefix="$5"

  if [ -z "$tag" ]; then
    echo "  No release for $prefix, skipping."
    return
  fi

  local version="${tag#*-meshtastic-v}"
  echo ""
  echo "=== $prefix: $tag (version $version) ==="

  # Remove old firmware and boot files for this board
  rm -f "$FW_DIR"/firmware-"$prefix"-*.bin
  rm -f "$FW_DIR"/"$prefix"-bootloader.bin "$FW_DIR"/"$prefix"-partitions.bin "$FW_DIR"/"$prefix"-boot_app0.bin

  # Download new firmware
  echo "  Downloading firmware..."
  gh release download "$tag" --repo "$repo" --pattern '*.bin' --dir "$FW_DIR" --clobber

  local factory_bin="firmware-${prefix}-${version}.factory.bin"
  local update_bin="firmware-${prefix}-${version}.bin"

  if [ ! -f "$FW_DIR/$factory_bin" ]; then
    echo "  ERROR: Expected $factory_bin not found" >&2
    ls "$FW_DIR"/firmware-"$prefix"-*.bin 2>/dev/null
    return 1
  fi

  # Extract boot files from factory binary (or use CI-provided ones if present)
  if [ ! -f "$FW_DIR/${prefix}-bootloader.bin" ]; then
    extract_boot_files "$FW_DIR/$factory_bin" "$prefix" "$chip"
  fi

  # Bootloader flash offset differs between ESP32 and ESP32-S3
  local bl_offset=0
  [ "$chip" = "ESP32" ] && bl_offset=4096

  local update_offset=65536

  # Factory manifest (always erases)
  cat > "$MANIFEST_DIR/${manifest_prefix}.json" <<EOF
{
  "name": "$(echo "$prefix" | tr '-' ' ' | sed 's/\b./\U&/g') – Meshtastic",
  "version": "$version",
  "builds": [
    {
      "chipFamily": "$chip",
      "parts": [
        {
          "path": "../firmware/$factory_bin",
          "offset": 0
        }
      ]
    }
  ]
}
EOF

  # Update manifest: include boot files so device survives even if user erases
  cat > "$MANIFEST_DIR/${manifest_prefix}-update.json" <<EOF
{
  "name": "$(echo "$prefix" | tr '-' ' ' | sed 's/\b./\U&/g') – Meshtastic (update)",
  "version": "$version",
  "new_install_prompt_erase": true,
  "builds": [
    {
      "chipFamily": "$chip",
      "parts": [
        { "path": "../firmware/${prefix}-bootloader.bin",  "offset": $bl_offset },
        { "path": "../firmware/${prefix}-partitions.bin",  "offset": 32768 },
        { "path": "../firmware/${prefix}-boot_app0.bin",   "offset": 57344 },
        { "path": "../firmware/$update_bin",               "offset": $update_offset }
      ]
    }
  ]
}
EOF

  echo "  Manifests updated."
}

update_board "$H2S_REPO" "$H2S_TAG" "h2s-dev" "ESP32"    "h2s-dev"
update_board "$H3S_REPO" "$H3S_TAG" "h3s-dev" "ESP32-S3" "h3s-dev"

# Update version displayed in flash.html
echo ""
echo "Updating flash.html..."
H2S_VER="${H2S_TAG#*-meshtastic-v}"
H3S_VER="${H3S_TAG#*-meshtastic-v}"
sed -i "s|Meshtastic v[0-9.]*[a-f0-9]*|Meshtastic v${H2S_VER}|" "$SITE_DIR/flash.html"

# Update release download links
sed -i "s|hobbyiot/LoRa-Nodes/releases/tag/[^\"]*|hobbyiot/LoRa-Nodes/releases/tag/$H2S_TAG|" "$SITE_DIR/flash.html"
sed -i "s|hobbyiot/H3S-Dev-V1/releases/tag/[^\"]*|hobbyiot/H3S-Dev-V1/releases/tag/$H3S_TAG|" "$SITE_DIR/flash.html"

# Update esptool commands in flash.html
sed -i "s|firmware-h2s-dev-[0-9.]*[a-f0-9]*.factory.bin|firmware-h2s-dev-${H2S_VER}.factory.bin|" "$SITE_DIR/flash.html"
sed -i "s|firmware-h3s-dev-[0-9.]*[a-f0-9]*.factory.bin|firmware-h3s-dev-${H3S_VER}.factory.bin|" "$SITE_DIR/flash.html"

echo ""
echo "Done. Updated firmware:"
ls -lh "$FW_DIR"/*.bin
echo ""
echo "Review changes with: git diff"
echo "Then commit and push when ready."
