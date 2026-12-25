// BotArena app: Arena (live duel), Replay (184-event hash-chained log),
// Leaderboard (12-bot round-robin + playoff), Version comparison, Developer
// (bot interface + JSON export/import + self-test). All screens are driven
// by the real engine in engine.js and the 12 strategies in bots.js.
import {
  runDuel, runRoundRobinLeague, runPlayoffBracket, compareBotVersions,
  exportDuelLogJson, importDuelLogJson, verifyEventHashChain,
} from "./engine.js";
import { ALL_BOTS, BOTS_BY_ID, BOT_VERSIONS, COMPARE_OPPONENT_IDS, COMPARE_SEEDS } from "./bots.js";
import { runBotArenaSelfTests } from "./selftest.js";

const params = new URLSearchParams(location.search);
const shot = params.get("shot") || "";
const state = {
  screen: shot === "replay" ? "replay" : shot === "league" ? "league"
    : shot === "compare" ? "compare" : shot === "developer" ? "developer" : "arena",
  botAId: params.get("a") || "taktik",
  botBId: params.get("b") || "kapitaen",
  seed: params.get("seed") || "arena-42",
  cursor: 16, // row index shown resolved: playing 1, order 17, score 17-18
  playing: false,
  timer: null,
  replaySeq: 143, // resolve event, playing 2 (seats swapped), order 17
  compareFamily: 0,
  imported: null,
  importMsg: "",
  selftest: null,
};
let duel = runDuel(BOTS_BY_ID[state.botAId], BOTS_BY_ID[state.botBId], state.seed);
const league = runRoundRobinLeague(ALL_BOTS, "league-v3");
const playoff = runPlayoffBracket(BOTS_BY_ID, league.standings, "league-v3");

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const app = document.getElementById("app");

function rebuildDuel() {
  duel = runDuel(BOTS_BY_ID[state.botAId], BOTS_BY_ID[state.botBId], state.seed);
  state.cursor = Math.min(state.cursor, 59);
  state.imported = null;
}
function seatView(row) {
  // Map a row's seats back to bot A / bot B (playing 2 swaps the seats).
  const aIsSeat0 = row.playing === 1;
  return {
    bidA: aIsSeat0 ? row.bid0 : row.bid1,
    bidB: aIsSeat0 ? row.bid1 : row.bid0,
    validA: aIsSeat0 ? row.valid0 : row.valid1,
    validB: aIsSeat0 ? row.valid1 : row.valid0,
    scoreA: (row.playing === 1 ? 0 : duel.playing1.score0) + (aIsSeat0 ? row.score0 : row.score1),
    scoreB: (row.playing === 1 ? 0 : duel.playing1.score1) + (aIsSeat0 ? row.score1 : row.score0),
    capA: aIsSeat0 ? row.cap0 : row.cap1,
    capB: aIsSeat0 ? row.cap1 : row.cap0,
    seatA: aIsSeat0 ? 0 : 1,
    seatB: aIsSeat0 ? 1 : 0,
  };
}
function partialStats(botId, uptoRow) {
  // Stats up to the row on screen, so the cover never shows future totals.
  const s = { wins: 0, bids: 0, passes: 0, marginSum: 0 };
  for (const r of duel.rows.slice(0, uptoRow + 1)) {
    const bid = r.seat0Id === botId ? r.bid0 : r.bid1;
    const valid = r.seat0Id === botId ? r.valid0 : r.valid1;
    if (bid === null) s.passes++;
    else if (valid) { s.bids++; s.marginSum += bid - r.cost; }
    if (r.winnerId === botId) s.wins++;
  }
  return s;
}
function capBar(left) {
  return '<div class="capbar">' + Array.from({ length: 24 }, (_, i) =>
    '<i class="' + (i < left ? "full" : "") + '"></i>').join("") + "</div>";
}
function botCard(bot, seat, score, cap, stats, isWinner, cls) {
  return '<section class="card botcard ' + cls + (isWinner ? " winner" : "") + '">' +
    '<div class="seatlab">SEAT ' + seat + (seat === 0 ? " · TIE PRIORITY" : "") + "</div>" +
    '<div class="avatar" style="background:' + bot.color + '">' + bot.glyph + "</div>" +
    '<div class="botname">' + esc(bot.name) + "</div>" +
    '<div class="bottag">' + esc(bot.tagline) + "</div>" +
    '<div class="score">' + score + '</div><div class="scorelab">RUNNING SCORE</div>' +
    capBar(cap) + '<div class="captext"><b>' + cap + "</b> / 24 capacity left</div>" +
    '<div class="botstats"><span><b>' + stats.wins + '</b>orders won so far</span>' +
    "<span><b>" + stats.bids + '</b>valid bids</span>' +
    "<span><b>" + stats.passes + '</b>passes</span>' +
    "<span><b>" + (stats.bids ? (stats.marginSum / stats.bids).toFixed(1) : "0") + "</b>avg margin</span></div></section>";
}
function header() {
  const tabs = [["arena", "Arena · live duel"], ["replay", "Replay · 184 events"],
    ["league", "Leaderboard · 132 duels"], ["compare", "Version compare"], ["developer", "Developer"]];
  return "<header><div class=\"logo\">BOT<span>ARENA</span></div>" +
    '<div class="tag">Replayable sealed-bid duel arena for <b>12 autonomous bots</b> — ' +
    "30 orders × 2 seat-swapped playings, hash-chained replay, round-robin league + playoff.</div>" +
    "<nav>" + tabs.map(([k, label]) =>
      '<button data-screen="' + k + '" class="' + (state.screen === k ? "on" : "") + '">' + label + "</button>").join("") +
    "</nav></header>";
}
function seedBar() {
  return '<div class="seedbar"><div><div class="lab">SEED</div><div class="seed">' + esc(duel.seed) + "</div></div>" +
    '<div><div class="lab">DUEL LOG HASH · SAME SEED = SAME LOG</div><div class="hash">' + duel.logHash + "</div></div>" +
    '<div class="meta"><b>' + esc(duel.botA.name) + " " + duel.totalA + " – " + duel.totalB + " " + esc(duel.botB.name) +
    "</b> final · winner <b>" + esc(duel.winnerName) + "</b><br>" +
    duel.eventCount + " hash-chained events · " + duel.stats.unfilled + " unfilled · " +
    duel.stats.ties + " tied bids · seat 0 wins ties</div></div>";
}
function track() {
  const rows = duel.rows;
  const rowHtml = (playing) => '<div class="trackrow"><div class="rl">PLAYING ' + playing +
    (playing === 1 ? "<br>A seat 0" : "<br>B seat 0") + '</div><div class="pips">' +
    rows.filter((r) => r.playing === playing).map((r) => {
      const idx = rows.indexOf(r);
      const cls = r.winnerId === duel.botA.id ? "a" : r.winnerId === duel.botB.id ? "b" : "none";
      const mark = r.winnerId === duel.botA.id ? "A" : r.winnerId === duel.botB.id ? "B" : "·";
      return '<div class="pip ' + cls + (idx === state.cursor ? " cur" : "") + '" data-row="' + idx +
        '" title="Order ' + (r.orderIndex + 1) + " size " + r.size + " ceiling " + r.ceiling + '">' + mark + "</div>";
    }).join("") + "</div></div>";
  return '<div class="track">' + rowHtml(1) + rowHtml(2) +
    '<div style="font-size:11.5px;color:#8fa6cf;margin-top:4px">Each pip = 1 of 60 orders (30 per playing, seats swapped for playing 2). ' +
    "A = " + esc(duel.botA.name) + " won · B = " + esc(duel.botB.name) + " won · · = no valid bid, order to nobody. Click a pip to jump.</div></div>";
}
function momentumBar(botA, botB, v) {
  const total = Math.max(1, v.scoreA + v.scoreB);
  const pctA = Math.round((v.scoreA / total) * 100);
  return '<div class="momentum"><span>' + esc(botA.name) + " " + v.scoreA + '</span>' +
    '<div class="mbar"><i style="width:' + pctA + '%;background:' + botA.color + '"></i>' +
    '<i style="width:' + (100 - pctA) + '%;background:' + botB.color + '"></i></div>' +
    "<span>" + v.scoreB + " " + esc(botB.name) + "</span></div>";
}
function nextOrderChip(cursor) {
  const next = duel.rows[cursor + 1];
  if (!next) return '<div class="nextchip">Final order shown — duel complete, replay it from the seed.</div>';
  return '<div class="nextchip">Next sealed order: playing ' + next.playing + " · order " +
    (next.orderIndex + 1) + "/30 · size " + next.size + " · ceiling " + next.ceiling +
    " · cost " + next.cost + " — bids stay hidden until you step.</div>";
}
function arenaScreen() {
  const row = duel.rows[state.cursor];
  const v = seatView(row);
  const botA = BOTS_BY_ID[state.botAId], botB = BOTS_BY_ID[state.botBId];
  const bidBox = (bot, bid, valid, won) =>
    '<div class="bidbox' + (won ? " win" : "") + '"><div class="who">' + esc(bot.name.toUpperCase()) +
    " SEALED BID</div>" + '<div class="bid">' + (bid === null ? "PASS" : bid) + "</div>" +
    '<div class="sub">' + (bid === null ? "no bid this order"
      : valid ? "valid · margin " + (bid - row.cost) + " if it wins" : "INVALID — not above cost / over ceiling / no capacity") +
    (won ? " · <b style='color:#34d399'>WINS +" + row.earned + "</b>" : "") + "</div></div>";
  const top5 = league.standings.slice(0, 5);
  return seedBar() +
    '<div class="grid3">' +
    botCard(botA, v.seatA, v.scoreA, v.capA, partialStats(botA.id, state.cursor), row.winnerId === botA.id, "a") +
    '<section class="card stage"><div class="orderlab">LIVE DUEL · PLAYING ' + row.playing + " OF 2 · SEATS " +
    (row.playing === 1 ? "AS DRAWN" : "SWAPPED") + '</div>' +
    '<div class="orderbig">Order ' + (row.orderIndex + 1) + " / 30</div>" +
    '<div class="tiles"><div class="tile"><div class="v">' + row.size + '</div><div class="k">CAPACITY UNITS</div></div>' +
    '<div class="tile"><div class="v">' + row.ceiling + '</div><div class="k">PRICE CEILING</div></div>' +
    '<div class="tile"><div class="v">' + row.cost + '</div><div class="k">COST · 3 / UNIT</div></div></div>' +
    '<div class="vs">' + bidBox(botA, v.bidA, v.validA, row.winnerId === botA.id) +
    '<div class="vsmid">VS<br>lowest<br>wins</div>' + bidBox(botB, v.bidB, v.validB, row.winnerId === botB.id) + "</div>" +
    '<div class="why"><b>Why:</b> ' + esc(row.why) + ". " +
    (row.winnerSeat >= 0 ? "Winner spends " + row.size + " capacity, earns bid − cost = <b>+" + row.earned + "</b>."
      : "No capacity spent, no points.") + "</div>" +
    momentumBar(botA, botB, v) + nextOrderChip(state.cursor) +
    '<div class="controls" style="justify-content:center">' +
    '<button class="btn" data-act="back">◀ Step back</button>' +
    '<button class="btn primary" data-act="play">' + (state.playing ? "❚❚ Pause" : "▶ Play") + "</button>" +
    '<button class="btn" data-act="fwd">Step forward ▶</button>' +
    '<button class="btn" data-act="restart">↺ Restart</button>' +
    '<button class="btn" data-act="end">Final ⏭</button></div>' +
    '<div class="controls" style="justify-content:center"><label>BOT A</label><select id="selA">' +
    ALL_BOTS.map((b) => '<option value="' + b.id + '"' + (b.id === state.botAId ? " selected" : "") + ">" + esc(b.name) + "</option>").join("") +
    '</select><label>BOT B</label><select id="selB">' +
    ALL_BOTS.map((b) => '<option value="' + b.id + '"' + (b.id === state.botBId ? " selected" : "") + ">" + esc(b.name) + "</option>").join("") +
    '</select><label>SEED</label><input id="seedIn" value="' + esc(state.seed) + '" size="11">' +
    '<button class="btn" data-act="newduel">New duel</button></div></section>' +
    botCard(botB, v.seatB, v.scoreB, v.capB, partialStats(botB.id, state.cursor), row.winnerId === botB.id, "b") +
    "</div>" + track() +
    '<div class="bottomgrid"><section class="card"><h2>League top 5 <span class="sub">of 12 · 132-duel round-robin · champion ' +
    esc(playoff.champion.name) + '</span></h2><table><tr><th>#</th><th>Bot</th><th>W-D-L</th><th>Pts</th><th>Avg</th><th>Elo</th></tr>' +
    top5.map((r) => "<tr><td>" + r.rank + '</td><td><span class="dot" style="background:' + BOTS_BY_ID[r.id].color + '"></span>' +
      esc(r.name) + "</td><td>" + r.wins + "-" + r.draws + "-" + r.losses + "</td><td><b>" + r.leaguePoints +
      "</b></td><td>" + r.avgScore.toFixed(1) + "</td><td>" + r.elo + "</td></tr>").join("") + "</table></section>" +
    '<section class="card"><h2>Rules, exactly as briefed</h2><ul class="rules">' +
    "<li><b>30 orders</b> per playing, size <b>1–5</b>, ceiling <b>8–28</b>; both bots start on <b>24 capacity</b>.</li>" +
    "<li>Hidden integer bid or pass; valid only <b>above cost (3/unit)</b>, <b>≤ ceiling</b>, capacity enough.</li>" +
    "<li><b>Lowest valid bid wins</b>; equal bids → <b>seat 0</b> (fixed, shown). No valid bid → nobody.</li>" +
    "<li>Winner spends capacity, earns <b>bid − cost</b>. Same orders replayed with <b>seats swapped</b>; higher total wins.</li></ul></section></div>";
}
function replayScreen() {
  const ev = duel.events[state.replaySeq];
  const row = duel.rows.find((r) => r.playing === ev.playing && r.orderIndex === ev.orderIndex);
  return '<div class="card" style="margin-bottom:12px"><div class="lab" style="font-size:11px;letter-spacing:2px;color:#8fa6cf;font-weight:800">REPLAY · REOPENED FROM SEED · STEP EVERY ORDER · WHY IT WAS WON OR LOST</div>' +
    '<div class="bigseed">SEED ' + esc(duel.seed) + '<br>HASH <span class="hash">' + duel.logHash + "</span></div>" +
    '<div style="font-size:13.5px;color:#9fb2d8;margin-top:6px">' + esc(duel.botA.name) + " " + duel.totalA + " – " + duel.totalB + " " +
    esc(duel.botB.name) + " · " + duel.eventCount + " hash-chained events (bid, bid, resolve × 60 orders + playing markers) · chain verified: <b style='color:#34d399'>" +
    verifyEventHashChain(duel.events) + "</b> · same seed + same bots = identical log, byte for byte.</div></div>" +
    '<div class="replaygrid"><section class="card"><h2>Event ' + (ev.seq + 1) + " / " + duel.eventCount +
    ' <span class="sub">' + esc(ev.type) + " · playing " + ev.playing + (ev.orderIndex >= 0 && ev.orderIndex < 30 ? " · order " + (ev.orderIndex + 1) + "/30" : "") + "</span></h2>" +
    '<div class="why" style="font-size:16px">' + esc(ev.note) + "</div>" +
    (row ? '<div class="kpis" style="margin-top:10px">' +
      '<div class="kpi"><div class="v">' + row.size + '</div><div class="k">SIZE</div></div>' +
      '<div class="kpi"><div class="v">' + row.ceiling + '</div><div class="k">CEILING</div></div>' +
      '<div class="kpi"><div class="v">' + (row.bid0 ?? "—") + " / " + (row.bid1 ?? "—") + '</div><div class="k">BIDS SEAT 0 / 1</div></div>' +
      '<div class="kpi"><div class="v">' + (row.winnerId ? esc((BOTS_BY_ID[row.winnerId] || {}).name || row.winnerId) : "nobody") + '</div><div class="k">WINNER · +' + row.earned + "</div></div></div>" +
      '<p style="font-size:13.5px;color:#c7d6f5;line-height:1.55"><b>Why:</b> ' + esc(row.why) +
      ". Score after: seat 0 " + row.score0 + " (cap " + row.cap0 + ") · seat 1 " + row.score1 + " (cap " + row.cap1 + ").</p>" : "") +
    '<input type="range" id="replayRange" min="0" max="' + (duel.eventCount - 1) + '" value="' + state.replaySeq + '">' +
    '<div class="controls"><button class="btn" data-act="rback">◀ Event</button>' +
    '<button class="btn" data-act="rorderback">◀◀ Order</button>' +
    '<button class="btn primary" data-act="rplay">' + (state.playing ? "❚❚ Pause" : "▶ Play replay") + "</button>" +
    '<button class="btn" data-act="rorderfwd">Order ▶▶</button>' +
    '<button class="btn" data-act="rfwd">Event ▶</button>' +
    '<span class="chip">event hash ' + ev.hash + "</span></div>" +
    '<h2 style="margin-top:14px">Export / import this duel log <span class="sub">JSON · hash chain re-verified on import</span></h2>' +
    '<textarea id="logText" rows="5">' + esc(exportDuelLogJson(duel).slice(0, 900)) + "…</textarea>" +
    '<div class="controls"><button class="btn" data-act="export">Export full JSON</button>' +
    '<button class="btn" data-act="import">Import + verify</button>' +
    (state.importMsg ? '<span class="chip">' + esc(state.importMsg) + "</span>" : "") + "</div></section>" +
    '<section class="card"><h2>Full event log <span class="sub">click any of the ' + duel.eventCount + " events</span></h2>" +
    '<div class="eventlist" id="eventList">' +
    duel.events.map((e) => '<div data-seq="' + e.seq + '" class="' + (e.seq === state.replaySeq ? "cur" : "") +
      '"><span class="seq">#' + String(e.seq + 1).padStart(3, "0") + "</span> " + esc(e.type) +
      (e.orderIndex >= 0 && e.orderIndex < 30 ? " · P" + e.playing + " order " + (e.orderIndex + 1) : "") +
      " — " + esc(e.note) + "</div>").join("") + "</div></section></div>";
}
function leagueScreen() {
  const s = league.standings;
  return '<div class="kpis" style="margin-bottom:12px">' +
    '<div class="kpi"><div class="v">12</div><div class="k">BOTS</div></div>' +
    '<div class="kpi"><div class="v">132</div><div class="k">DUELS · EACH PAIR, BOTH SEAT ORDERS</div></div>' +
    '<div class="kpi"><div class="v">7,920</div><div class="k">ORDERS PLAYED</div></div>' +
    '<div class="kpi"><div class="v">' + esc(s[0].name) + '</div><div class="k">LEAGUE LEADER · ' + s[0].leaguePoints + ' PTS</div></div>' +
    '<div class="kpi"><div class="v">' + esc(playoff.champion.name) + '</div><div class="k">PLAYOFF CHAMPION</div></div></div>' +
    '<div class="bottomgrid" style="grid-template-columns:1.55fr 1fr;margin-top:0"><section class="card">' +
    "<h2>Leaderboard <span class=\"sub\">round-robin · 3 pts win / 1 draw · seeds league-v3-001…132 · deterministic</span></h2>" +
    "<table><tr><th>#</th><th>Bot</th><th>P</th><th>W</th><th>D</th><th>L</th><th>Pts</th><th>Avg score</th><th>Diff</th><th>Order wins</th><th>Elo</th></tr>" +
    s.map((r) => '<tr class="' + (r.rank <= 4 ? "hl" : "") + '"><td>' + r.rank + '</td><td><span class="dot" style="background:' +
      BOTS_BY_ID[r.id].color + '"></span><b>' + esc(r.name) + "</b></td><td>" + r.played + "</td><td>" + r.wins + "</td><td>" +
      r.draws + "</td><td>" + r.losses + "</td><td><b>" + r.leaguePoints + "</b></td><td>" + r.avgScore.toFixed(1) +
      "</td><td>" + (r.diff > 0 ? "+" : "") + r.diff + "</td><td>" + r.orderWins + "</td><td>" + r.elo + "</td></tr>").join("") +
    "</table><p style=\"font-size:12px;color:#8fa6cf\">Top 4 (highlighted) enter the playoff. Elo: K=24 from 1500, updated duel by duel in seed order.</p></section>" +
    '<section class="card bracket"><h2>Playoff bracket <span class="sub">top 4 · fresh seeds</span></h2>' +
    [["Semi 1 · #1 v #4", playoff.semi1], ["Semi 2 · #2 v #3", playoff.semi2], ["Final", playoff.final]].map(([label, d]) =>
      '<div class="match"><b>' + label + "</b><br>" + esc(d.botA.name) + " <b>" + d.totalA + " – " + d.totalB + "</b> " +
      esc(d.botB.name) + "<br><span style=\"color:#8fa6cf;font-size:12px\">seed " + esc(d.seed) + " · hash " + d.logHash +
      " · winner <b style='color:#34d399'>" + esc(d.winnerName) + "</b></span></div>").join("") +
    '<div class="why">Champion: <b>' + esc(playoff.champion.name) + "</b> — every playoff duel replays from its seed.</div></section></div>" +
    '<section class="card" style="margin-top:12px"><h2>Bot roster <span class="sub">12 deterministic strategies</span></h2><div class="chips">' +
    ALL_BOTS.map((b) => '<span class="chip"><span class="dot" style="background:' + b.color + '"></span>' + esc(b.name) + " — " + esc(b.tagline) + "</span>").join("") +
    "</div></section>";
}
function compareScreen() {
  const pair = BOT_VERSIONS[state.compareFamily];
  const opponents = COMPARE_OPPONENT_IDS.map((id) => BOTS_BY_ID[id]);
  const cmp = compareBotVersions(pair.x, pair.y, opponents, COMPARE_SEEDS);
  return '<section class="card" style="margin-bottom:12px"><h2>Version comparison <span class="sub">same 3 opponents · same seeds · only the bot version changes</span></h2>' +
    '<div class="controls"><label>BOT FAMILY</label><select id="cmpFamily">' +
    BOT_VERSIONS.map((p, i) => '<option value="' + i + '"' + (i === state.compareFamily ? " selected" : "") + ">" + esc(p.family) + " v1 vs v2</option>").join("") +
    '</select><span class="chip">opponents: ' + opponents.map((o) => esc(o.name)).join(", ") + "</span>" +
    '<span class="chip">seeds: ' + COMPARE_SEEDS.join(", ") + "</span></div>" +
    '<div class="kpis" style="margin-top:10px">' +
    '<div class="kpi"><div class="v">' + esc(pair.x.name) + " " + cmp.totalX + '</div><div class="k">TOTAL · ' + cmp.winsX + "/3 DUELS WON</div></div>" +
    '<div class="kpi"><div class="v" style="color:' + (cmp.delta >= 0 ? "#34d399" : "#f87171") + '">' + (cmp.delta >= 0 ? "+" : "") + cmp.delta +
    '</div><div class="k">DELTA V2 − V1</div></div>' +
    '<div class="kpi"><div class="v">' + esc(pair.y.name) + " " + cmp.totalY + '</div><div class="k">TOTAL · ' + cmp.winsY + "/3 DUELS WON</div></div>" +
    '<div class="kpi"><div class="v">' + cmp.changedOrders.length + '</div><div class="k">ORDERS WHERE THE RESULT CHANGED</div></div></div>' +
    "<table style=\"margin-top:10px\"><tr><th>Opponent</th><th>Seed</th><th>" + esc(pair.x.name) + "</th><th>" + esc(pair.y.name) +
    "</th><th>Delta</th><th>Log hashes X / Y</th></tr>" +
    cmp.legs.map((l) => "<tr><td><b>" + esc(l.opponent) + "</b></td><td>" + esc(l.seed) + "</td><td>" + l.xScore + "–" + l.xAgainst +
      " (" + l.xResult + ")</td><td>" + l.yScore + "–" + l.yAgainst + " (" + l.yResult + ')</td><td class="' +
      (l.delta >= 0 ? "pos" : "neg") + '">' + (l.delta >= 0 ? "+" : "") + l.delta +
      '</td><td style="font-family:ui-monospace,monospace;font-size:11px">' + l.hashX + "<br>" + l.hashY + "</td></tr>").join("") +
    "</table></section>" +
    '<div class="bottomgrid" style="margin-top:0"><section class="card"><h2>Orders where the result changed <span class="sub">' +
    cmp.changedOrders.length + ' of 180 orders · bid or winner differs</span></h2><div class="changed">' +
    (cmp.changedOrders.length ? cmp.changedOrders.map((c) =>
      "<div><b>vs " + esc(c.opponent) + "</b> · playing " + c.playing + " order " + (c.orderIndex + 1) +
      " · size " + c.size + " ceiling " + c.ceiling + " cost " + c.cost + " — " + esc(c.note) + "</div>").join("")
      : "<div>No order changed between these versions on these seeds.</div>") + "</div></section>" +
    '<section class="card"><h2>Developer interface <span class="sub">a bot is one function</span></h2>' +
    '<pre class="code">function myBot(state) {\n  // state: orderIndex, ordersLeft, size,\n  // ceiling, cost, capacityLeft, ownScore,\n  // seat, random()  (seeded, deterministic)\n  if (state.ceiling &lt;= state.cost) return null; // pass\n  return state.cost + 2; // integer bid\n}\n// exportDuelLogJson(duel) / importDuelLogJson(text)\n// import re-verifies the 184-event hash chain.</pre>' +
    '<p style="font-size:12.5px;color:#9fb2d8;line-height:1.5">Full interface, add-a-bot guide, JSON export/import and the ' +
    "self-test live on the Developer screen. " + esc(pair.y.tagline) + ".</p></section></div>";
}
function developerScreen() {
  const st = state.selftest;
  return '<div class="bottomgrid" style="grid-template-columns:1fr 1fr;margin-top:0">' +
    '<section class="card"><h2>Bot interface <span class="sub">JavaScript function · visible state in, bid or pass out</span></h2>' +
    '<pre class="code">// A bot sees only the order, the ceiling and\n// its own remaining capacity (per the brief).\nfunction myBot(state) {\n  // state = { orderIndex, ordersLeft, size,\n  //   ceiling, cost, costPerUnit, capacityLeft,\n  //   ownScore, seat, random() }\n  if (state.capacityLeft &lt; state.size) return null;\n  if (state.ceiling &lt;= state.cost) return null; // pass\n  return state.cost + 2; // integer, above cost,\n}                        // at or below ceiling\n\n// Register it in game/src/bots.js:\n// { id:"mybot", name:"MyBot", color:"#fff",\n//   glyph:"MY", tagline:"...", bid: myBot }\n// then add it to ALL_BOTS — league, playoff,\n// replay and comparison pick it up.</pre>' +
    '<h2 style="margin-top:14px">Self-test <span class="sub">rules · determinism · hash chain · league maths</span></h2>' +
    '<div class="controls"><button class="btn primary" data-act="selftest">Run self-test</button>' +
    (st ? '<span class="chip" style="font-size:14px">' + st.passed + " / " + st.total + " checks pass" + (st.allPass ? " ✓" : " ✗") + "</span>" : "") + "</div>" +
    (st ? '<div class="changed" style="max-height:220px;margin-top:8px">' + st.checks.map((c) =>
      "<div>" + (c.pass ? "✓" : "✗") + " " + esc(c.name) + "</div>").join("") + "</div>" : "") + "</section>" +
    '<section class="card"><h2>Duel log JSON <span class="sub">exportDuelLogJson / importDuelLogJson</span></h2>' +
    '<textarea id="logText" rows="12">' + esc(exportDuelLogJson(duel).slice(0, 1600)) + "…</textarea>" +
    '<div class="controls"><button class="btn" data-act="export">Export full JSON</button>' +
    '<button class="btn" data-act="import">Import + verify hash chain</button>' +
    (state.importMsg ? '<span class="chip">' + esc(state.importMsg) + "</span>" : "") + "</div>" +
    '<p style="font-size:12.5px;color:#9fb2d8;line-height:1.55">Export carries seed, both bots, all 30 orders, 60 order rows and ' +
    duel.eventCount + " hash-chained events. Import rejects any log whose chain or final logHash was edited. " +
    "Current duel: seed <b>" + esc(duel.seed) + "</b>, hash <b>" + duel.logHash + "</b>.</p></section></div>" +
    '<section class="card" style="margin-top:12px"><h2>All 12 bot strategies</h2><div class="roster">' +
    ALL_BOTS.map((b) => '<div class="rostercard"><div class="nm"><span class="dot" style="background:' + b.color + '"></span>' +
      esc(b.name) + "</div><p><b>" + esc(b.tagline) + ".</b> " + esc(b.strategy) + "</p></div>").join("") +
    "</div></section>";
}
function render() {
  const screens = { arena: arenaScreen, replay: replayScreen, league: leagueScreen, compare: compareScreen, developer: developerScreen };
  app.innerHTML = header() + screens[state.screen]() +
    '<div class="foot">BotArena v3 · 12 bots · 30 orders × 2 playings · 184-event hash-chained replay · 132-duel league + playoff · ' +
    "offline, no network, no build step · seed " + esc(duel.seed) + " · log hash " + duel.logHash + "</div>";
  document.getElementById("status").textContent =
    "BotArena " + state.screen + " screen, seed " + duel.seed + ", log hash " + duel.logHash;
  const list = document.getElementById("eventList");
  if (list) { const cur = list.querySelector(".cur"); if (cur) list.scrollTop = Math.max(0, cur.offsetTop - list.offsetTop - 90); }
}
function stopPlay() { state.playing = false; if (state.timer) clearInterval(state.timer); state.timer = null; }
app.addEventListener("click", (e) => {
  const navBtn = e.target.closest("[data-screen]");
  if (navBtn) { stopPlay(); state.screen = navBtn.dataset.screen; render(); return; }
  const pip = e.target.closest("[data-row]");
  if (pip) { state.cursor = Number(pip.dataset.row); render(); return; }
  const evEl = e.target.closest("[data-seq]");
  if (evEl) { state.replaySeq = Number(evEl.dataset.seq); render(); return; }
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === "fwd") state.cursor = Math.min(59, state.cursor + 1);
  else if (act === "back") state.cursor = Math.max(0, state.cursor - 1);
  else if (act === "restart") { stopPlay(); state.cursor = 0; }
  else if (act === "end") { stopPlay(); state.cursor = 59; }
  else if (act === "play") {
    if (state.playing) stopPlay();
    else {
      state.playing = true;
      state.timer = setInterval(() => {
        if (state.cursor >= 59) { stopPlay(); render(); return; }
        state.cursor++; render();
      }, 850);
    }
  } else if (act === "newduel") {
    state.botAId = document.getElementById("selA").value;
    state.botBId = document.getElementById("selB").value;
    state.seed = document.getElementById("seedIn").value.trim() || "arena-42";
    state.cursor = 0; rebuildDuel();
  } else if (act === "rfwd") state.replaySeq = Math.min(duel.eventCount - 1, state.replaySeq + 1);
  else if (act === "rback") state.replaySeq = Math.max(0, state.replaySeq - 1);
  else if (act === "rorderfwd") state.replaySeq = Math.min(duel.eventCount - 1, state.replaySeq + 3);
  else if (act === "rorderback") state.replaySeq = Math.max(0, state.replaySeq - 3);
  else if (act === "rplay") {
    if (state.playing) stopPlay();
    else {
      state.playing = true;
      state.timer = setInterval(() => {
        if (state.replaySeq >= duel.eventCount - 1) { stopPlay(); render(); return; }
        state.replaySeq++; render();
      }, 420);
    }
  } else if (act === "export") {
    const ta = document.getElementById("logText");
    ta.value = exportDuelLogJson(duel); ta.select();
    state.importMsg = "exported " + duel.eventCount + " events, hash " + duel.logHash;
    render(); document.getElementById("logText").value = exportDuelLogJson(duel);
    return;
  } else if (act === "import") {
    try {
      const text = document.getElementById("logText").value;
      const data = importDuelLogJson(text.replace(/…$/, ""));
      state.imported = data;
      state.importMsg = "✓ verified: seed " + data.seed + ", " + data.eventCount + " events, hash " + data.logHash;
    } catch (err) { state.importMsg = "✗ " + err.message; }
  } else if (act === "selftest") {
    state.selftest = runBotArenaSelfTests();
  }
  render();
});
app.addEventListener("change", (e) => {
  if (e.target.id === "cmpFamily") { state.compareFamily = Number(e.target.value); render(); }
  if (e.target.id === "replayRange") { state.replaySeq = Number(e.target.value); render(); }
});
app.addEventListener("input", (e) => {
  if (e.target.id === "replayRange") { state.replaySeq = Number(e.target.value); }
});
document.addEventListener("keydown", (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
  if (e.key === "ArrowRight") {
    if (state.screen === "replay") state.replaySeq = Math.min(duel.eventCount - 1, state.replaySeq + 1);
    else state.cursor = Math.min(59, state.cursor + 1);
    render();
  } else if (e.key === "ArrowLeft") {
    if (state.screen === "replay") state.replaySeq = Math.max(0, state.replaySeq - 1);
    else state.cursor = Math.max(0, state.cursor - 1);
    render();
  }
});
if (shot === "replay") state.replaySeq = 143;
render();
