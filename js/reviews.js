(function () {
  'use strict';

  // Replace with your deployed Apps Script URL
  var REVIEWS_API = 'https://script.google.com/macros/s/AKfycbzC0JqCrAi5nV8FZ2U3BTvwzcUcQSLiJ8wZKNKyGr6uFH_q-4zTQTUtF57NTeacMpZHxw/exec';

  var PRODUCTS = ['H2S-Dev', 'H3S-Dev'];
  var cache = {};

  function stars(rating, interactive) {
    var html = '';
    for (var i = 1; i <= 5; i++) {
      var cls = i <= rating ? 'star filled' : 'star';
      if (interactive) {
        html += '<span class="' + cls + '" data-star="' + i + '">&#9733;</span>';
      } else {
        html += '<span class="' + cls + '">&#9733;</span>';
      }
    }
    return html;
  }

  function timeAgo(iso) {
    var diff = Date.now() - new Date(iso).getTime();
    var mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + 'h ago';
    var days = Math.floor(hrs / 24);
    if (days < 30) return days + 'd ago';
    var months = Math.floor(days / 30);
    return months + 'mo ago';
  }

  function renderSummary(container, reviews, interactive) {
    var starsClass = 'rv-stars-lg' + (interactive ? ' rv-stars-input' : '');
    if (!reviews.length) {
      container.innerHTML =
        '<div class="rv-summary">' +
          '<span class="rv-rate-label">Rate product</span>' +
          '<div class="' + starsClass + '">' + stars(0, interactive) + '</div>' +
        '</div>';
      return;
    }
    var sum = 0;
    for (var i = 0; i < reviews.length; i++) sum += reviews[i].rating;
    var avg = sum / reviews.length;

    container.innerHTML =
      '<div class="rv-summary">' +
        '<span class="rv-rate-label">Rate product</span>' +
        '<span class="rv-avg">' + avg.toFixed(1) + '</span>' +
        '<div class="' + starsClass + '">' + stars(Math.round(avg), interactive) + '</div>' +
        '<span class="rv-count">' + reviews.length + ' review' + (reviews.length !== 1 ? 's' : '') + '</span>' +
      '</div>';
  }

  function renderList(container, reviews) {
    if (!reviews.length) {
      container.innerHTML = '';
      return;
    }

    var sorted = reviews.slice().sort(function (a, b) {
      return new Date(b.timestamp) - new Date(a.timestamp);
    });

    var html = '';
    var limit = Math.min(sorted.length, 10);
    for (var i = 0; i < limit; i++) {
      var r = sorted[i];
      html +=
        '<div class="rv-item">' +
          '<div class="rv-item-head">' +
            '<span class="rv-stars-sm">' + stars(r.rating) + '</span>' +
            '<strong class="rv-name">' + escHtml(r.name) + '</strong>' +
            '<span class="rv-time">' + timeAgo(r.timestamp) + '</span>' +
          '</div>' +
          (r.comment ? '<p class="rv-comment">' + escHtml(r.comment) + '</p>' : '') +
        '</div>';
    }
    if (sorted.length > limit) {
      html += '<p class="rv-more">' + (sorted.length - limit) + ' more review' + (sorted.length - limit !== 1 ? 's' : '') + '</p>';
    }
    container.innerHTML = html;
  }

  function escHtml(s) {
    var d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function loadReviews(product, cb) {
    if (!REVIEWS_API) {
      cb([]);
      return;
    }
    var url = REVIEWS_API + '?product=' + encodeURIComponent(product);
    fetch(url)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        cache[product] = data.reviews || [];
        cb(cache[product]);
      })
      .catch(function () { cb(cache[product] || []); });
  }

  function submitReview(product, rating, comment, name, honeypot, cb) {
    if (!REVIEWS_API) {
      cb(false, 'Reviews API not configured');
      return;
    }

    var reviewId = localStorage.getItem('rvid_' + product) || '';

    fetch(REVIEWS_API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        product: product,
        rating: rating,
        comment: comment,
        name: name,
        website: honeypot,
        reviewId: reviewId
      })
    })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (data.error) {
        cb(false, data.error);
      } else {
        if (data.reviewId) localStorage.setItem('rvid_' + product, data.reviewId);
        localStorage.setItem('rv_' + product, '1');
        cb(true);
      }
    })
    .catch(function () { cb(false, 'Network error, please try again'); });
  }

  function initWidget(product, container) {
    var id = product.replace(/[^a-zA-Z0-9]/g, '');

    function render() {
      var reviewed = localStorage.getItem('rv_' + product) && localStorage.getItem('rvid_' + product);

      container.innerHTML =
        '<div class="rv-widget">' +
          '<div class="rv-bar">' +
            '<div class="rv-bar-left">' +
              '<button class="btn rv-write-btn" id="rv-toggle-' + id + '">' +
                (reviewed ? 'Edit review' : 'Write a review') +
              '</button>' +
              (!reviewed ? '<span class="rv-no-reviews" id="rv-none-' + id + '">No reviews yet</span>' : '') +
            '</div>' +
            '<div class="rv-right">' +
              '<div class="rv-summary-wrap" id="rv-sum-' + id + '"></div>' +
              '<div class="rv-quick" id="rv-quick-' + id + '" style="display:none">' +
                '<button class="btn primary rv-quick-btn" id="rv-qsub-' + id + '">Submit rating</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="rv-form-panel" id="rv-panel-' + id + '" style="display:none">' +
            '<form class="rv-form" id="rv-form-' + id + '">' +
              '<input type="hidden" name="rating" id="rv-rat-' + id + '" value="0">' +
              '<div class="rv-selected-rating" id="rv-sel-' + id + '"></div>' +
              '<div class="rv-field">' +
                '<label>Name <span class="rv-opt">(optional)</span></label>' +
                '<input type="text" name="name" placeholder="Anonymous" maxlength="60">' +
              '</div>' +
              '<div class="rv-field">' +
                '<label>Comment <span class="rv-opt">(optional)</span></label>' +
                '<textarea name="comment" rows="3" placeholder="Share your experience..." maxlength="1000"></textarea>' +
              '</div>' +
              '<input type="text" name="website" id="rv-hp-' + product + '" style="display:none" tabindex="-1" autocomplete="off">' +
              '<div class="rv-field">' +
                '<button type="submit" class="btn primary">Submit review</button>' +
                '<span class="rv-msg" id="rv-msg-' + id + '"></span>' +
              '</div>' +
            '</form>' +
          '</div>' +
          '<div class="rv-list" id="rv-list-' + id + '"></div>' +
        '</div>';

      var summaryEl = document.getElementById('rv-sum-' + id);
      var listEl = document.getElementById('rv-list-' + id);
      var toggleBtn = document.getElementById('rv-toggle-' + id);
      var panel = document.getElementById('rv-panel-' + id);
      var ratingInput = document.getElementById('rv-rat-' + id);
      var selDisplay = document.getElementById('rv-sel-' + id);
      var noReviewsEl = document.getElementById('rv-none-' + id);
      var quickBar = document.getElementById('rv-quick-' + id);
      var quickBtn = document.getElementById('rv-qsub-' + id);
      var selectedRating = 0;

      function refresh() {
        loadReviews(product, function (reviews) {
          renderSummary(summaryEl, reviews, true);
          renderList(listEl, reviews);
          if (noReviewsEl && reviews.length) noReviewsEl.style.display = 'none';
        });
      }

      function updateSelDisplay() {
        selDisplay.innerHTML = selectedRating
          ? '<span class="rv-sel-label">Your rating: <span class="rv-stars-sm">' + stars(selectedRating) + '</span></span>'
          : '';
      }

      function setRating(r) {
        selectedRating = r;
        ratingInput.value = r;
        updateSelDisplay();
      }

      function openForm(presetRating) {
        panel.style.display = 'block';
        quickBar.style.display = 'none';
        toggleBtn.textContent = 'Cancel';
        if (presetRating) setRating(presetRating);
      }

      function closeForm() {
        panel.style.display = 'none';
        quickBar.style.display = 'none';
        toggleBtn.textContent = reviewed ? 'Edit review' : 'Write a review';
      }

      function onSubmitted() {
        reviewed = true;
        panel.style.display = 'none';
        quickBar.style.display = 'none';
        toggleBtn.textContent = 'Edit review';
        if (noReviewsEl) noReviewsEl.style.display = 'none';
        refresh();
      }

      toggleBtn.addEventListener('click', function () {
        if (panel.style.display !== 'none') {
          closeForm();
        } else {
          openForm();
        }
      });

      summaryEl.addEventListener('click', function (e) {
        var star = e.target.closest('[data-star]');
        if (!star) return;
        var rating = parseInt(star.dataset.star);
        setRating(rating);
        if (panel.style.display === 'none') {
          quickBtn.disabled = false;
          quickBtn.textContent = 'Submit rating';
          quickBar.style.display = 'flex';
        }
        var allBar = summaryEl.querySelectorAll('.rv-stars-input .star');
        for (var i = 0; i < allBar.length; i++) {
          allBar[i].classList.toggle('filled', i < rating);
        }
      });

      summaryEl.addEventListener('mouseover', function (e) {
        var star = e.target.closest('[data-star]');
        if (!star) return;
        var hover = parseInt(star.dataset.star);
        var allBar = summaryEl.querySelectorAll('.rv-stars-input .star');
        for (var i = 0; i < allBar.length; i++) {
          allBar[i].classList.toggle('hover', i < hover);
        }
      });

      summaryEl.addEventListener('mouseleave', function () {
        var allBar = summaryEl.querySelectorAll('.rv-stars-input .star');
        for (var i = 0; i < allBar.length; i++) {
          allBar[i].classList.remove('hover');
        }
      });

      quickBtn.addEventListener('click', function () {
        if (selectedRating < 1) return;
        quickBtn.disabled = true;
        quickBtn.textContent = 'Submitting...';
        submitReview(product, selectedRating, '', '', '', function (ok) {
          if (ok) {
            onSubmitted();
          } else {
            quickBtn.disabled = false;
            quickBtn.textContent = 'Submit rating';
          }
        });
      });

      var form = document.getElementById('rv-form-' + id);
      var msg = document.getElementById('rv-msg-' + id);

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (selectedRating < 1) {
          msg.textContent = 'Please click a star rating above';
          msg.className = 'rv-msg rv-msg-err';
          return;
        }
        var btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = 'Submitting...';
        msg.textContent = '';
        var honeypot = document.getElementById('rv-hp-' + product).value;

        submitReview(
          product,
          selectedRating,
          form.comment.value.trim(),
          form.name.value.trim(),
          honeypot,
          function (ok, error) {
            if (ok) {
              onSubmitted();
            } else {
              msg.textContent = error || 'Something went wrong';
              msg.className = 'rv-msg rv-msg-err';
              btn.disabled = false;
              btn.textContent = 'Submit review';
            }
          }
        );
      });

      refresh();
    }

    render();
  }

  document.addEventListener('DOMContentLoaded', function () {
    var widgets = document.querySelectorAll('[data-reviews]');
    for (var i = 0; i < widgets.length; i++) {
      var product = widgets[i].getAttribute('data-reviews');
      if (PRODUCTS.indexOf(product) !== -1) {
        initWidget(product, widgets[i]);
      }
    }
  });
})();
