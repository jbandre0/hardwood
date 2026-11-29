import { shell, fail } from "../ui.js";
import { loadCore, resetCores, esc, teamLinkPlain as teamLink, articleHTML, signed } from "../data.js";
import { combobox } from "../combobox.js";
import { computeBoard, BOARD_DEFAULTS } from "../league/bracketology.js";
import { suggestField, validateField, movement, fieldChanges, REGIONS } from "../league/field.js";
import { setContent, toOverlay } from "../league/league.js";
import { semiPairs } from "../league/tournament.js";
import { saveOverlay } from "../league/store.js";
import { downloadSeasonExport } from "../export-download.js";

(async function main() {
  const view = shell("bracketology");
  try {
    const core = await loadCore();
    const { state, teams, season } = core;
    const S = { ...BOARD_DEFAULTS, ...core.data.bracketology?.settings };
    const picksAll = () => state.content.picks;
    const weeks = () => [...new Set(picksAll().map((p) => p.week))].sort((a, b) => a - b);
    let week = weeks().length ? weeks()[weeks().length - 1] : null;
    let editing = false, mode = location.hash === "#list" ? "list" : "bracket";

    function board() {
      const through = season.day;
      const adj = state.content.commAdj.filter((a) => a.week === (week ?? 0));
      const rows = computeBoard({ teams: teams.map((t) => ({ id: t.id, conf: t.conf, rating: t.rating, eff: t.eff })), games: state.games, throughDay: through, picks: picksAll().filter((p) => week != null && p.week === week - 1), commAdj: adj, settings: S }).rows;
      return rows;
    }
    async function persist() { await saveOverlay(season.id, toOverlay(state, state.extraGames || [])); resetCores(); }

    function render() {
      const wk = weeks(), cur = picksAll().filter((p) => p.week === week), prev = picksAll().filter((p) => p.week === week - 1);
      const pm = new Map(prev.map((p) => [p.team, p]));
      const art = state.content.articles.find((a) => (!a.type || /bracket/i.test(a.type)) && a.week === week);
      const cell = (p) => { const t = teams[p.team], m = movement(p, pm.get(p.team)); return `<div class="bk-team">${p.seed ? `<span class="sd">${p.seed}</span>` : '<span></span>'}${teamLink(t)}<span class="faint" style="font-size:.78rem">${p.bid === "Auto" ? "Auto bid" : ""}${p.ff ? " First Four" : ""}</span><span class="mv ${m.kind}" title="${esc(m.long)}">${m.kind === "same" ? "no change" : esc(m.long)}</span></div>`; };
      const field = cur.filter((p) => p.group === "Field");
      const regionCard = (R) => `<div class="card"><div class="card-head"><h2>${R}</h2></div>${field.filter((p) => p.region === R).sort((a, b) => a.seed - b.seed).map(cell).join("")}</div>`;
      const group = (g) => cur.filter((p) => p.group === g).sort((a, b) => (a.bubble ?? 0) - (b.bubble ?? 0)).map(cell).join("") || '<span class="muted">None</span>';
      const val = week != null ? validateField(cur, (id) => teams[id] && teams[id].conf) : { errors: [], warnings: [] };
      view.innerHTML = `
        <div class="page-title"><span class="kicker">${esc(season.label)}</span><h1>Bracketology</h1>
          <p>The weekly projected field. Seeds come from a committee score: half power rating (how good you are), half résumé rating (wins above bubble: what you've earned).</p></div>
        <div class="card" style="margin-bottom:18px"><div class="btn-row">
          ${wk.length ? `<div class="field" style="min-width:180px"><label for="wk">Week</label><div id="cbWk"></div></div>` : ""}
          <button class="btn ghost" id="edit" type="button">${editing ? "Close editor" : "Edit / new week"}</button>
          <button class="btn ghost" id="exportBk" type="button" title="Download the season so far for a bracketology session with Claude">Export for bracketology</button></div></div>
        ${editing ? editor() : ""}
        ${week == null ? '<div class="card empty"><h3>No bracketology yet</h3><p>Use Edit / new week to suggest a field from the current results.</p></div>' : `
        ${val.errors.length ? `<div class="card" style="margin-bottom:18px;border-color:var(--down)"><b>Field problems</b><ul>${val.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>` : ""}
        <div class="seg" style="margin-bottom:14px" id="modes"><button type="button" data-m="bracket" class="${mode === "bracket" ? "on" : ""}">Bracket</button><button type="button" data-m="list" class="${mode === "list" ? "on" : ""}">Seed list</button></div>
        ${mode === "bracket" ? projectedBracket(field, pm) : `<div class="grid cols-2" style="margin-bottom:18px">${REGIONS.map(regionCard).join("")}</div>`}
        ${changesCard(cur, prev)}
        <div class="grid cols-2" style="margin-bottom:18px"><div class="card"><div class="card-head"><h2>First Four Out</h2></div>${group("First Four Out")}</div><div class="card"><div class="card-head"><h2>Next Four Out</h2></div>${group("Next Four Out")}</div></div>
        ${art ? `<div class="card"><div class="card-head"><h2>${esc(art.headline || art.heading || "This week")}</h2></div><div class="prose">${articleHTML(art.body)}</div></div>` : ""}`}`;
      if (wk.length) combobox(document.getElementById("cbWk"), { id: "wk", value: String(week), options: wk.map((w) => ({ value: String(w), label: w === 0 ? "Preseason" : "Week " + w })), onChange: (v) => { week = +v; render(); } });
      document.getElementById("edit").onclick = () => { editing = !editing; render(); };
      document.getElementById("exportBk").onclick = () => downloadSeasonExport(core);
      view.querySelectorAll("#modes button").forEach((b) => b.onclick = () => { mode = b.dataset.m; history.replaceState(null, "", mode === "list" ? "#list" : "#"); render(); });
      if (editing) wireEditor();
    }

    function changesCard(cur, prev) {
      if (!prev.length) return "";
      const C = fieldChanges(cur, prev), nm = (id) => teamLink(teams[id]);
      const list = (rows, f) => rows.length ? rows.map((r) => `<div class="chg-row">${nm(r.team)}<span class="faint">${f(r)}</span></div>`).join("") : '<p class="faint" style="margin:4px 0 0">None</p>';
      return `<div class="card" style="margin-bottom:18px"><div class="card-head"><h2>What changed since week ${week - 1}</h2><span class="muted">${C.up.length} up, ${C.down.length} down, ${C.newIn.length} new, ${C.dropped.length} out, ${C.same.length} unchanged</span></div>
        <div class="grid cols-2" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:18px">
          <div><h3 class="chg-h up">Moved up</h3>${list(C.up, (r) => `<span class="mv up">Up ${r.m.n}</span> ${r.was.seed} to ${r.seed} seed`)}</div>
          <div><h3 class="chg-h down">Moved down</h3>${list(C.down, (r) => `<span class="mv down">Down ${r.m.n}</span> ${r.was.seed} to ${r.seed} seed`)}</div>
          <div><h3 class="chg-h new">Newly in the field</h3>${list(C.newIn, (r) => `<span class="mv new">${r.was ? esc(r.was.group) : "new to the board"}</span> now a ${r.seed} seed`)}</div>
          <div><h3 class="chg-h out">Dropped out</h3>${list(C.dropped, (r) => `<span class="mv out">Out</span> was a ${r.was.seed} seed${r.now ? `, now ${esc(r.now.group.toLowerCase())}` : ""}`)}</div>
        </div></div>`;
    }

    // The projected field drawn exactly like the March Madness bracket: first-round matchups in bracket order, later
    // rounds empty, First Four slots shown as "A / B".
    function projectedBracket(field, prevMap) {
      const PAIRS = [[1, 16], [8, 9], [5, 12], [4, 13], [6, 11], [3, 14], [7, 10], [2, 15]];
      const LABELS = ["First Round", "Second Round", "Sweet 16", "Elite Eight"];
      const at = (R, sd) => field.filter((p) => p.region === R && p.seed === sd);
      const mvSpan = (p) => { const m = movement(p, prevMap.get(p.team)); return m.short ? `<span class="mv ${m.kind}">${esc(m.short)}</span>` : ""; };
      const slot = (R, sd) => {
        const ps = at(R, sd);
        if (!ps.length) return `<div class="tm lose"><span class="sd">${sd}</span><span class="nm faint">open</span><span class="pts"></span></div>`;
        if (ps.length === 1) { const p = ps[0], t = teams[p.team], m = movement(p, prevMap.get(p.team)); return `<a class="tm win ${p.bid === "Auto" ? "aq" : ""}" href="team.html?t=${t.slug}" title="${esc(t.name)} ${t.w}-${t.l}${p.bid === "Auto" ? ", automatic bid" : ""}. ${esc(m.long)} since last week"><span class="sd">${sd}</span><span class="nm">${esc(t.name)}</span><span class="pts">${mvSpan(p)}</span></a>`; }
        const names = ps.map((p) => teams[p.team].name);
        return `<div class="tm win ff-slot ${ps.every((p) => p.bid === "Auto") ? "aq" : ""}" title="First Four: ${esc(ps.map((p) => `${teams[p.team].name} (${movement(p, prevMap.get(p.team)).long})`).join(" vs "))}"><span class="sd">${sd}</span><span class="nm">${esc(names.join(" / "))}</span><span class="pts">${ps.map(mvSpan).join(" ")}</span></div>`;
      };
      const empty = `<div class="game"><div class="tm"><span class="sd"></span><span class="nm faint">&nbsp;</span><span class="pts"></span></div><div class="tm"><span class="sd"></span><span class="nm faint">&nbsp;</span><span class="pts"></span></div></div>`;
      const region = (R, flip) => {
        const r64 = PAIRS.map(([a, b]) => `<div class="game">${slot(R, a)}${slot(R, b)}</div>`);
        const col = (boxes) => { const out = []; for (let i = 0; i < boxes.length; i += 2) out.push(`<div class="pair">${boxes[i]}${boxes[i + 1]}</div>`); return `<div class="round">${out.join("")}</div>`; };
        const one = field.find((p) => p.region === R && p.seed === 1 && !p.ff);
        return `<section class="region ${flip ? "flip" : ""}" aria-label="${R} region"><div class="region-title"><h2>${R}</h2>${one ? `<span class="pill mint">1 seed: ${esc(teams[one.team].name)}</span>` : ""}</div>
          ${LABELS.map((l) => `<div class="round-label">${l}</div>`).join("")}${col(r64)}${col(Array(4).fill(empty))}${col(Array(2).fill(empty))}<div class="round">${empty}</div></section>`;
      };
      const ones = field.filter((p) => p.seed === 1 && !p.ff).map((p) => p);
      const ffGames = [1, 2, 3, 4].map((k) => field.filter((p) => p.ff === k)).filter((x) => x.length === 2);
      const P = semiPairs(field);
      return `<div class="card" style="margin-bottom:18px;padding:22px 18px"><div class="bracket-scroll"><div class="bracket">
          ${region(P[0][0], false)}${region(P[1][0], true)}
          <div class="ff-center"><div class="muted" style="text-align:center"><div class="round-label">Final Four</div>${P[0][0]} vs ${P[0][1]}</div>
            <div class="champ-card"><div class="crown">Projected No. 1 seeds</div>${ones.map((p) => `<div style="margin:6px 0"><b>${esc(teams[p.team].name)}</b> <span style="opacity:.75">${esc(p.region)}</span></div>`).join("")}
              ${ffGames.length ? `<div class="crown" style="margin-top:14px">First Four (Dayton)</div>${ffGames.map((g) => `<div style="font-size:.85rem;margin:4px 0">${g[0].seed}: ${esc(teams[g[0].team].name)} vs ${esc(teams[g[1].team].name)}</div>`).join("")}` : ""}</div>
            <div class="muted" style="text-align:center"><div class="round-label">Final Four</div>${P[1][0]} vs ${P[1][1]}</div></div>
          ${region(P[0][1], false)}${region(P[1][1], true)}
        </div></div><p class="faint" style="margin:12px 0 0;font-size:.82rem"><span class="mv up">▲2</span> moved up two seed lines since last week, <span class="mv down">▼2</span> down two, <span class="mv new">NEW</span> / <span class="mv in">IN</span> newly in the field. A peach edge marks an automatic bid (projected conference champion). Two names in one slot are a First Four game. Scroll sideways on a phone.</p></div>`;
    }

    function editor() {
      return `<div class="card" style="margin-bottom:18px" id="ed"><div class="card-head"><h2>Editor</h2><span class="muted">${season.status === "complete" ? "This season is complete; edits change the archive in this browser only." : "Through day " + season.day}</span></div>
        <p class="muted">Suggest builds a full field from the Board for a new week (auto-bid = best Score per conference). Seeds are set by S-curve, and same-conference teams are kept out of each other's first two rounds. Saved to this browser; use Commissioner export to back up.</p>
        <div class="btn-row"><button class="btn" id="suggest" type="button">Suggest week ${(weeks().slice(-1)[0] ?? -1) + 1}</button><button class="btn ghost" id="del" type="button" ${week == null ? "disabled" : ""}>Delete week ${week ?? ""}</button></div><p id="edmsg" class="muted"></p></div>`;
    }
    function wireEditor() {
      const msg = document.getElementById("edmsg");
      document.getElementById("suggest").onclick = async () => {
        const nw = (weeks().slice(-1)[0] ?? -1) + 1, rows = board();
        const picks = suggestField(rows, S.atLarge).map((p) => ({ ...p, week: nw }));
        const v = validateField(picks, (id) => teams[id] && teams[id].conf);
        if (v.errors.length) { msg.textContent = "Suggested field invalid: " + v.errors[0]; return; }
        setContent(state, "picks", [...picksAll(), ...picks]);
        const ap = state.content.ap; state.content.weeks[nw] = season.day;
        await persist(); location.reload();
      };
      document.getElementById("del").onclick = async () => {
        if (!confirm(`Delete bracketology week ${week}? This cannot be undone (backup first).`)) return;
        setContent(state, "picks", picksAll().filter((p) => p.week !== week));
        await persist(); location.reload();
      };
    }
    render();
  } catch (e) { fail(view, e); }
})();
