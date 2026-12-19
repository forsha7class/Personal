/* ============================================================
   DIKA/OS — first-visit language chooser
   Opens the bilingual dialog when a visitor has not chosen a
   language on this device yet. The choice is stored under
   `dika.lang` and honoured by the header language switch too.
   ============================================================ */
(function () {
  "use strict";

  var STORE_KEY = "dika.lang";
  var modal = document.getElementById("langModal");
  var pageLang = document.documentElement.lang === "id" ? "id" : "en";
  var lastFocus = null;

  function readPref() {
    try {
      var value = localStorage.getItem(STORE_KEY);
      return value === "en" || value === "id" ? value : null;
    } catch (error) {
      return null;
    }
  }

  function writePref(value) {
    if (value !== "en" && value !== "id") return;
    try {
      localStorage.setItem(STORE_KEY, value);
    } catch (error) {
      /* private mode — ask again on the next page */
    }
  }

  /* remember the choice made through the header language switch */
  document.addEventListener("click", function (event) {
    var link = event.target.closest ? event.target.closest(".lang-switch[data-lang]") : null;
    if (link) writePref(link.getAttribute("data-lang"));
  });

  if (!modal) return;

  var card = modal.querySelector(".lang-modal-card");
  var options = Array.prototype.slice.call(modal.querySelectorAll(".lang-option"));
  var closeButton = modal.querySelector(".lang-modal-close");
  var frame = 0;

  function focusables() {
    return Array.prototype.slice
      .call(modal.querySelectorAll("a[href], button:not([disabled])"))
      .filter(function (el) {
        return el.offsetParent !== null;
      });
  }

  function close(remember) {
    if (remember !== false) writePref(pageLang);
    modal.classList.remove("is-open");
    document.documentElement.classList.remove("lang-modal-open");
    if (stateTimer) window.clearTimeout(stateTimer);
    stateTimer = window.setTimeout(function () {
      modal.hidden = true;
      modal.removeAttribute("data-open");
      if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
    }, 280);
  }

  var stateTimer = 0;

  function open() {
    lastFocus = document.activeElement;
    modal.hidden = false;
    modal.setAttribute("data-open", "true");
    document.documentElement.classList.add("lang-modal-open");
    /* double rAF so the entrance transition runs after the element paints */
    frame = window.requestAnimationFrame(function () {
      frame = window.requestAnimationFrame(function () {
        modal.classList.add("is-open");
        if (card) card.focus();
      });
    });
  }

  options.forEach(function (option) {
    option.addEventListener("click", function (event) {
      var target = option.getAttribute("data-lang");
      writePref(target);
      if (target === pageLang) {
        event.preventDefault();
        close(false);
      }
    });
  });

  if (closeButton) {
    closeButton.addEventListener("click", function () {
      close(true);
    });
  }

  modal.addEventListener("click", function (event) {
    if (event.target === modal) close(true);
  });

  document.addEventListener("keydown", function (event) {
    if (modal.hidden) return;

    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }

    if (event.key !== "Tab") return;

    var items = focusables();
    if (!items.length) {
      event.preventDefault();
      return;
    }

    var first = items[0];
    var last = items[items.length - 1];
    var active = document.activeElement;

    if (event.shiftKey) {
      if (active === first || active === card || !modal.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last) {
      event.preventDefault();
      first.focus();
    }
  });

  if (!readPref()) {
    if (document.readyState === "loading") {
      document.addEventListener(
        "DOMContentLoaded",
        function () {
          open();
        },
        { once: true }
      );
    } else {
      open();
    }
  }

  window.addEventListener("pagehide", function () {
    if (frame) window.cancelAnimationFrame(frame);
  });
})();
