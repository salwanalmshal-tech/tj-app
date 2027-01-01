// 1.8.23: dark mode is set before the page is drawn, so there is no white flash. Loaded first, as a plain script (see index.html).
// The choice is remembered on this computer only (never in the data file). No choice yet = light.
try { if (localStorage.getItem('tj-theme') === 'dark') document.documentElement.setAttribute('data-theme', 'dark'); } catch { /* light */ }
