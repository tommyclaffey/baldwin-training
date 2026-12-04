// Dec 2 (Mise dark mode): the Mise look's light / dark choice, on <html> before the first paint so dark never flashes
// light. Only when the last look on this device was Mise (or none yet: signed out is Mise). lib/theme.ts takes over once
// the app runs. Loaded from index.html (the CSP allows only our own scripts, so not inline).
try {
  var l = localStorage.getItem('look');
  if ((!l || l === 'mise') && localStorage.getItem('mise-theme') === 'dark') document.documentElement.classList.add('brand-mise', 'mise-dark');
} catch (e) { /* private mode */ }
