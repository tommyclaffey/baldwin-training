// Dec 2 (Mise dark mode): the Mise look's light / dark choice, on <html> before the first paint so dark never flashes
// light. Only when the last look on this device was Mise (or none yet: signed out is Mise). lib/theme.ts takes over once
// the app runs. Loaded from index.html (the CSP allows only our own scripts, so not inline).
// Dec 4 (every look has the light / dark button): another look's dark is painted the same way, from the page and ink
// colours lib/theme.ts kept for it (`look-paint`), and its glass (`look-glass`) is on <html> before the app runs too.
// Dec 6: the phone's status bar colour too (<meta name="theme-color">), so light isn't topped by black or dark by cream.
try {
  var l = localStorage.getItem('look'), bar = localStorage.getItem('mise-theme') === 'dark' ? '#121011' : '#F4F1ED';
  if ((!l || l === 'mise') && localStorage.getItem('mise-theme') === 'dark') document.documentElement.classList.add('brand-mise', 'mise-dark');
  if (l && l !== 'mise') {
    var p = JSON.parse(localStorage.getItem('look-paint') || 'null');
    if (p && p.b === l && /^#[0-9a-f]{6}$/i.test(p.bar)) bar = p.bar; else bar = '';
    if (localStorage.getItem('look-glass') !== '0') document.documentElement.classList.add('look-glass');
    if (localStorage.getItem('look-theme:' + l) === 'dark') {
      document.documentElement.classList.add('look-dark');
      if (p && p.b === l && p.dark && /^#[0-9a-f]{6}$/i.test(p.page)) { document.documentElement.style.backgroundColor = p.page; document.documentElement.style.color = p.ink; }
    }
  }
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta && bar) meta.setAttribute('content', bar);
} catch (e) { /* private mode */ }
