// 1.8.23 dark mode: every named colour has a light and a dark value, the light chart is unchanged, the dark chart keeps both lines
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import * as SC from '../js/scans.js';
const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
const block = (start) => { const i = css.indexOf(start); return css.slice(i, css.indexOf('}', i)); };
const names = (b) => new Set([...b.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const light = names(block(':root{')), dark = names(block(':root[data-theme="dark"]{'));
test('every colour name has a light and a dark value', () => { assert.ok(light.size > 100); assert.deepEqual([...light].filter((n) => !dark.has(n)), []); assert.deepEqual([...dark].filter((n) => !light.has(n)), []); });
test('every colour name used on the screens exists', () => {
  for (const f of ['css/app.css', 'js/calc.js', 'js/ui/dashboard.js', 'js/ui/reports.js', 'js/ui/history.js']) { const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8'); for (const m of s.matchAll(/var\((--[xy]-[\w-]+|--\w+-t)[,)]/g)) assert.ok(light.has(m[1]), f + ' ' + m[1]); }
});
const cfg = (u) => JSON.parse(decodeURIComponent(u.split('#')[1]));
test('light chart as before, dark chart with both lines and no studies_overrides', () => {
  const l = cfg(SC.chartUrl('NASDAQ:NVDA', 'https://x.y/z')), d = cfg(SC.chartUrl('NASDAQ:NVDA', 'https://x.y/z', true));
  assert.equal(l.theme, 'light'); assert.deepEqual(l.studies, SC.CHART_STUDIES); assert.equal('backgroundColor' in l, false);
  assert.equal(d.theme, 'dark'); assert.deepEqual(d.studies.map((s) => [s.id, s.inputs]), SC.CHART_STUDIES.map((s) => [s.id, s.inputs])); assert.equal(d.studies[1].overrides['plot.color'], '#FFFFFF');
  for (const c of [l, d]) assert.equal('studies_overrides' in c, false); assert.equal('overrides' in l, false); assert.equal(d.overrides['mainSeriesProperties.barStyle.upColor'], '#5B98FC'); assert.equal(d.backgroundColor, '#22262F');
});
test('every new rule at the end of the css is dark only, except the hidden list columns', () => {
  const tail = css.slice(css.indexOf('1.8.23 dark mode (releases/')).replace(/\/\*[\s\S]*?\*\//g, ''); const from = tail.slice(tail.indexOf('*/') + 2);
  const open = []; for (const m of from.matchAll(/([^{}]+)\{/g)) for (const x of m[1].trim().split(/,(?![^(]*\))/)) if (!x.trim().startsWith(':root[data-theme="dark"]')) open.push(x.trim());
  assert.equal(/op-pg|\.pc-(sym|vals|small|size)|\.pcard \.cv/.test(from), false, 'Open positions keeps its own look in dark (his rule 01-01-2027)');
  assert.deepEqual(open, ['.themeb', '.themeb:hover', '.sc-lhd', '.sc-lx', '.sc-c1', '@container scpanel (max-width:364px)']);
});
test('the list finds its columns whatever the scanner calls them', () => {
  assert.deepEqual(SC.listCols(['No.', 'Ticker', 'Change', 'Change from Open', 'Market Cap', 'Sector']), { ch: 'Change', mc: 'Market Cap', se: 'Sector' });
  assert.deepEqual(SC.listCols(['Chg %', 'Price']), { ch: 'Chg %', mc: null, se: null }); assert.deepEqual(SC.listCols(undefined), { ch: null, mc: null, se: null });
});
test('Change %', () => {
  for (const [v, text, dir] of [['-3.04%', '-3.04%', -1], ['14.79%', '+14.79%', 1], ['+1.5', '+1.50%', 1], ['−0.62%', '-0.62%', -1], ['0.00%', '0.00%', 0], ['-0.001%', '0.00%', 0], ['', '–', 0], [undefined, '–', 0], ['-', '–', 0], ['abc', '–', 0], ['1,25%', '+1.25%', 1]]) assert.deepEqual(SC.changeCell(v), { text, dir }, String(v));
});
test('Market Cap as Finviz shows it', () => {
  for (const [v, t] of [['1229384.34', '1229.38B'], ['51340', '51.34B'], ['492.32', '492.32M'], ['9.89', '9.89M'], ['1,530', '1.53B'], ['1.53B', '1.53B'], ['492.32M', '492.32M'], ['1.2T', '1200.00B'], ['1530000000', '1.53B'], ['', '–'], ['-', '–'], [undefined, '–'], ['0', '–']]) assert.equal(SC.capCell(v), t, String(v));
});
