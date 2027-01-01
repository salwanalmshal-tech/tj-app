// 1.8.23 dark mode (agreed with him 01-01-2027): one sun / moon button in the top bar. One click changes all of TJ; the choice is
// remembered on this computer. Only colours change (css/app.css), so the screen is not drawn again and nothing he typed is lost.
import { h } from './dom.js';

export const isDark = () => typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
const SUN = 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4';
const MOON = 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z';
function icon(path) {
  const NS = 'http://www.w3.org/2000/svg'; const g = document.createElementNS(NS, 'svg'); const p = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 17, height: 17, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) g.setAttribute(k, v);
  p.setAttribute('d', path); g.append(p); return g;
}
export function setDark(on) {
  if (on) document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem('tj-theme', on ? 'dark' : 'light'); } catch { /* works, only not remembered */ }
  window.dispatchEvent(new Event('tj-theme')); // the TradingView chart in Scans loads again in the new colours
}
export function themeButton() {
  const b = h('button', { type: 'button', class: 'themeb', onClick: () => { setDark(!isDark()); paint(); } });
  const paint = () => { const d = isDark(); const t = d ? 'Light' : 'Dark'; b.title = t; b.setAttribute('aria-label', t); b.replaceChildren(icon(d ? SUN : MOON)); };
  paint(); return b;
}
