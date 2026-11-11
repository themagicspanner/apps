/* Work Tools theme: Soft Platinum (default), GitHub light or GitHub dark.
   Each tool keeps its own choice (localStorage "worktools.theme:<file name>",
   value "github" or "github-dark"; anything else means Platinum). A tool
   that has never been set falls back to the old shared "worktools.theme".
   Runs in the <head> so the page draws in the right theme straight away.
   The tool's settings menu holds an element with [data-theme-choice];
   this script fills it with the Platinum / Light / Dark switch. */
(function () {
  var file = (location.pathname.split('/').pop() || 'index').replace(/\.html?$/i, '');
  var KEY = 'worktools.theme:' + file, OLD = 'worktools.theme';
  function valid(v) { return v === 'github' || v === 'github-dark' ? v : 'platinum'; }
  function read() {
    try {
      var v = localStorage.getItem(KEY);
      return valid(v !== null ? v : localStorage.getItem(OLD));
    } catch (e) { return 'platinum'; }
  }
  function apply(theme) {
    var root = document.documentElement;
    if (theme === 'platinum') { if (root.hasAttribute('data-theme')) root.removeAttribute('data-theme'); }
    else if (root.getAttribute('data-theme') !== theme) root.setAttribute('data-theme', theme);
    var buttons = document.querySelectorAll('[data-theme-choice] button');
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-choice') === theme;
      buttons[i].classList.toggle('on', on);
      buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  function set(theme) {
    theme = valid(theme);
    try { localStorage.setItem(KEY, theme); } catch (e) {}
    apply(theme);
  }
  window.WorkToolsTheme = { get: read, set: set, key: KEY };
  apply(read());
  // The same tool open in another tab changed its theme
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(read()); });
  document.addEventListener('DOMContentLoaded', function () {
    var slots = document.querySelectorAll('[data-theme-choice]');
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      if (slot.querySelector('button')) continue;
      slot.classList.add('seg', 'theme-choice');
      slot.setAttribute('role', 'group');
      slot.setAttribute('aria-label', 'Theme');
      slot.innerHTML = '<button type="button" data-choice="platinum">Platinum</button>' +
                       '<button type="button" data-choice="github">Light</button>' +
                       '<button type="button" data-choice="github-dark">Dark</button>';
      slot.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-choice]');
        if (!b) return;
        e.stopPropagation();          // choosing a theme keeps the menu open
        set(b.getAttribute('data-choice'));
      });
    }
    apply(read());
  });
})();
