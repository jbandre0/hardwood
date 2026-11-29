// Printable one-page bracket (US Letter landscape, ESPN printable layout) of a season's official NCAA field.
//   node tools/print_bracket.cjs <season-id> <out.pdf> [--field <file.json>]   (needs Playwright; fonts: Liberation Sans or Arial)
// The field comes from data/official-fields.json (or --field: a JSON array of {team, seed, region, ff, record, overall?}).
// Left column = the regions of Final Four game 1, right column = game 2 (semiPairs: No. 1 overall vs No. 4 from Season 6).
const fs = require('fs'), path = require('path'), os = require('os'), { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const [seasonId, OUT] = process.argv.slice(2), fieldArg = process.argv.indexOf('--field');
if (!seasonId || !OUT) { console.error('usage: node tools/print_bracket.cjs <season-id> <out.pdf> [--field <file.json>]'); process.exit(2); }
const L = require(path.join(ROOT, 'data/league.json'));
const F = fieldArg > 0 ? JSON.parse(fs.readFileSync(process.argv[fieldArg + 1], 'utf8')) : (require(path.join(ROOT, 'data/official-fields.json'))[seasonId] || {}).field;
if (!F || F.length !== 68) { console.error(`No 68-team official field for ${seasonId}.`); process.exit(1); }
const S = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-bracket-')), SEASON_NO = seasonId.replace(/\D+/g, '');
(async () => {
const { semiPairs } = await import(path.join(ROOT, 'js/league/tournament.js'));
const P = semiPairs(F);
const ORDER = [1, 16, 8, 9, 5, 12, 4, 13, 6, 11, 3, 14, 7, 10, 2, 15];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const nm = (id) => L[id].name;
const slotText = (region, seed) => {
  const t = F.filter((f) => f.region === region && f.seed === seed);
  if (t.length === 2) return `(${seed}) ${nm(t[0].team)}/${nm(t[1].team)}`;
  return `(${seed}) ${nm(t[0].team)} (${t[0].record})`;
};
const W = 1290, mx = (x) => W - x;          // mirror for the right half
let g = '';
const line = (x1, y1, x2, y2, w = 1.1) => { g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="${w}"/>`; };
const text = (x, y, s, cls, anchor = 'start', max) => { g += `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}"${max ? ` data-max="${max}"` : ''}>${esc(s)}</text>`; };

// header
line(75, 11, 1215, 11, 1.6);
const heads = [['First Round', 'Day 49', 106], ['Second Round', 'Day 50', 218], ['Sweet 16', 'Day 51', 330], ['Elite Eight', 'Day 52', 427], ['Final Four', 'Day 53', 527]];
for (const [a, b, x] of heads) { text(x, 31, a, 'h1', 'middle'); text(x, 42, b, 'h2', 'middle'); text(mx(x), 31, a, 'h1', 'middle'); text(mx(x), 42, b, 'h2', 'middle'); }
text(645, 26, 'NATIONAL', 'h1b', 'middle'); text(645, 37, 'CHAMPIONSHIP', 'h1b', 'middle');

// First Four boxes: left two feed the left half (East), right two the right half (South, West)
const ff = (n) => F.filter((f) => f.ff === n);
const ffGames = [1, 2, 3, 4].filter((n) => ff(n).length === 2), leftSide = (n) => P[0].includes(ff(n)[0].region);
const ffOrder = [...ffGames.filter(leftSide).sort((a, b) => b - a), ...ffGames.filter((n) => !leftSide(n)).sort((a, b) => b - a)];
const boxes = ffOrder.map((n, i) => [[290, 470, 650, 830][i], n]);
for (const [x, n] of boxes) {
  const t = ff(n); line(x, 85, x + 173, 85); line(x, 107, x + 173, 107); line(x + 173, 85, x + 173, 107);
  text(x + 5, 81, `(${t[0].seed}) ${nm(t[0].team)} (${t[0].record})`, 'tm', 'start', 165);
  text(x + 5, 103, `(${t[1].seed}) ${nm(t[1].team)} (${t[1].record})`, 'tm', 'start', 165);
}
text(258, 99, 'First Four', 'h2', 'middle'); text(1034, 99, 'First Four', 'h2', 'middle');

// one region: side = 'L' | 'R', top = y of the first team's line
function region(name, top, side) {
  const X = side === 'L' ? (x) => x : mx;
  const xs = [75, 245, 330, 415, 490];
  let ys = ORDER.map((_, i) => top + 22 * i);
  // first round: team lines with names
  ORDER.forEach((seed, i) => {
    line(X(xs[0]), ys[i], X(xs[1]), ys[i]);
    text(side === 'L' ? 78 : mx(245) + 3, ys[i] - 5, slotText(name, seed), 'tm', 'start', 164);
  });
  for (let r = 1; r <= 4; r++) {
    const nx = [];
    for (let k = 0; k < ys.length; k += 2) {
      const y = (ys[k] + ys[k + 1]) / 2; line(X(xs[r]), ys[k], X(xs[r]), ys[k + 1]);
      if (r < 4) line(X(xs[r]), y, X(xs[r + 1]), y);
      if (r === 1 && k % 4 === 0) { const px = side === 'L' ? 289 : mx(289); text(px, y + 10, `Pod ${k / 4 + 1}`, 'pod', 'middle'); text(px, y + 19, 'Days 49-50', 'pod', 'middle'); }
      nx.push(y);
    }
    ys = nx;
  }
  const ry = ys[0]; line(X(490), ry, X(568), ry);
  const lx = side === 'L' ? 447 : mx(447);
  text(lx, ry + 8, name, 'reg', 'middle'); text(lx, ry + 19, 'Regional', 'pod', 'middle'); text(lx, ry + 28, 'Days 51-52', 'pod', 'middle');
  return ry;
}
const a = region(P[0][0], 142, 'L'), b = region(P[0][1], 518, 'L'), c = region(P[1][0], 142, 'R'), d = region(P[1][1], 518, 'R');
line(568, a, 568, b); line(568, 350, 715, 350);
line(mx(568), c, mx(568), d); line(mx(568), 636, mx(715), 636);
g += `<rect x="583" y="474" width="132" height="36" fill="none" stroke="#000" stroke-width="1.1"/>`;
text(649, 447, 'Hardwood Sim', 'lbl', 'middle'); text(649, 461, 'Day 54', 'lbl', 'middle'); text(649, 527, 'CHAMPION', 'champ', 'middle');
text(501, 487, 'Final Four', 'lbl', 'middle'); text(501, 501, 'Day 53', 'lbl', 'middle');
text(mx(501), 487, 'Final Four', 'lbl', 'middle'); text(mx(501), 501, 'Day 53', 'lbl', 'middle');
// title block
text(647, 160, "HARDWOOD SIM'S", 'mens', 'middle'); line(537, 169, 757, 169, 3);
text(647, 201, 'NCAA TOURNAMENT', 't1', 'middle'); text(647, 241, 'BRACKET', 't2', 'middle');
line(537, 258, 597, 258, 1.2); line(697, 258, 757, 258, 1.2); text(647, 267, 'SEASON ' + SEASON_NO, 't3', 'middle');

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:BC;font-weight:800;src:url(file://${ROOT}/fonts/BarlowCondensed-800.woff2)}
@font-face{font-family:BC;font-weight:500;src:url(file://${ROOT}/fonts/BarlowCondensed-500.woff2)}
@page{size:11in 8.5in;margin:0} html,body{margin:0;background:#fff}
svg{display:block;width:11in;height:8.5in}
text{font-family:'Liberation Sans',Arial,Helvetica,sans-serif;fill:#000}
.tm{font-size:9.6px;font-weight:700}.h1{font-size:10.2px;font-weight:700}.h1b{font-size:10.2px;font-weight:700}.h2{font-size:9px;font-weight:700}
.pod{font-size:7.4px;font-weight:700}.reg{font-size:19px;font-weight:700}.lbl{font-size:10.5px;font-weight:700}.champ{font-size:12px;font-weight:700;letter-spacing:.06em}
.mens{font-size:16px;font-weight:700}.t1{font-family:BC;font-weight:800;font-size:37px;letter-spacing:.005em}.t2{font-family:BC;font-weight:800;font-size:50px;letter-spacing:.01em}.t3{font-family:BC;font-weight:500;font-size:25px;letter-spacing:.06em}
</style></head><body><svg viewBox="40 0 1215 851" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">${g}</svg></body></html>`;
fs.writeFileSync(S + '/bracket.html', html);
{
  const b = await chromium.launch(), p = await b.newPage();
  await p.goto('file://' + S + '/bracket.html'); await p.evaluate(() => document.fonts.ready);
  const squeezed = await p.evaluate(() => { let n = 0; document.querySelectorAll('text[data-max]').forEach((t) => { const m = +t.dataset.max; if (t.getComputedTextLength() > m) { t.setAttribute('textLength', m); t.setAttribute('lengthAdjust', 'spacingAndGlyphs'); n++; } }); return n; });
  console.log('names squeezed to fit:', squeezed);
  await p.pdf({ path: OUT, width: '11in', height: '8.5in', printBackground: true, pageRanges: '1' });
  await b.close(); fs.rmSync(S, { recursive: true, force: true });
  console.log('Wrote', OUT, `(Final Four: ${P[0].join(' vs ')}, ${P[1].join(' vs ')})`);
}
})();
