// HobbyIoT Reviews — Google Apps Script
// Deploy as: Web app → Anyone → Execute as: Me
//
// Setup:
// 1. Create a Google Sheet with a tab named "Reviews"
// 2. Add headers in row 1: Product | Rating | Comment | Name | Timestamp
// 3. Open Extensions → Apps Script, paste this code
// 4. Deploy → New deployment → Web app
//    - Execute as: Me
//    - Who has access: Anyone
// 5. Copy the deployment URL and set it as REVIEWS_API in js/reviews.js

// Sheet columns: Product | Rating | Comment | Name | Timestamp | ReviewID

function doGet(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Reviews');
  var rows = sheet.getDataRange().getValues();
  var reviews = [];

  for (var i = 1; i < rows.length; i++) {
    if (!rows[i][0] || !rows[i][1]) continue;
    reviews.push({
      product: rows[i][0],
      rating: Number(rows[i][1]),
      comment: String(rows[i][2] || ''),
      name: String(rows[i][3] || 'Anonymous'),
      timestamp: rows[i][4]
    });
  }

  var product = (e && e.parameter && e.parameter.product) ? e.parameter.product : null;
  if (product) {
    reviews = reviews.filter(function(r) { return r.product === product; });
  }

  return ContentService
    .createTextOutput(JSON.stringify({ reviews: reviews }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);

    var product = String(data.product || '').trim();
    var rating = Number(data.rating);
    var comment = String(data.comment || '').trim().substring(0, 1000);
    var name = String(data.name || '').trim().substring(0, 60) || 'Anonymous';
    var reviewId = String(data.reviewId || '').trim().substring(0, 64);

    var validProducts = ['H2S-Dev', 'H3S-Dev'];
    if (validProducts.indexOf(product) === -1 || rating < 1 || rating > 5 || Math.floor(rating) !== rating) {
      return ContentService
        .createTextOutput(JSON.stringify({ error: 'Invalid data' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Honeypot check
    if (data.website) {
      return ContentService
        .createTextOutput(JSON.stringify({ success: true }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Reviews');

    // If reviewId provided, find and update existing row
    if (reviewId) {
      var rows = sheet.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][5]) === reviewId) {
          var row = i + 1;
          sheet.getRange(row, 2).setValue(rating);
          sheet.getRange(row, 3).setValue(comment);
          sheet.getRange(row, 4).setValue(name);
          sheet.getRange(row, 5).setValue(new Date().toISOString());
          return ContentService
            .createTextOutput(JSON.stringify({ success: true }))
            .setMimeType(ContentService.MimeType.JSON);
        }
      }
    }

    // New review — generate ID if not provided
    if (!reviewId) {
      reviewId = Utilities.getUuid();
    }
    sheet.appendRow([product, rating, comment, name, new Date().toISOString(), reviewId]);

    return ContentService
      .createTextOutput(JSON.stringify({ success: true, reviewId: reviewId }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ error: 'Server error' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
