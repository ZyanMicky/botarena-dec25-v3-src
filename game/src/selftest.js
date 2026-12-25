// BotArena self-test: rules fidelity, determinism, hash chain, league maths.
// Run in the browser (Developer screen) or with `node selftest.mjs`.
import {
  ORDERS_PER_PLAYING, START_CAPACITY, COST_PER_UNIT, generateOrders, validateBid,
  runDuel, runRoundRobinLeague, runPlayoffBracket, compareBotVersions,
  exportDuelLogJson, importDuelLogJson, verifyEventHashChain, hashSeedToInt, makeSeededRng,
} from "./engine.js";
import { ALL_BOTS, BOTS_BY_ID, BOT_VERSIONS, COMPARE_OPPONENT_IDS, COMPARE_SEEDS } from "./bots.js";

export function runBotArenaSelfTests() {
  const checks = [];
  const ok = (name, cond) => checks.push({ name, pass: Boolean(cond) });
  const eq = (name, a, b) => ok(name + " (" + a + " = " + b + ")", a === b);

  // Order generation: 30 orders, size 1-5, ceiling 8-28, cost 3/unit.
  const orders = generateOrders("arena-42");
  eq("30 orders per playing", orders.length, ORDERS_PER_PLAYING);
  ok("every size in 1..5", orders.every((o) => o.size >= 1 && o.size <= 5));
  ok("every ceiling in 8..28", orders.every((o) => o.ceiling >= 8 && o.ceiling <= 28));
  ok("cost is 3 per unit", orders.every((o) => o.cost === o.size * COST_PER_UNIT));
  eq("start capacity is 24", START_CAPACITY, 24);
  ok("same seed, same orders", JSON.stringify(generateOrders("arena-42")) === JSON.stringify(orders));
  ok("different seed, different orders", JSON.stringify(generateOrders("arena-43")) !== JSON.stringify(orders));
  ok("seed hash is stable", hashSeedToInt("arena-42") === hashSeedToInt("arena-42"));
  const rngA = makeSeededRng("x"), rngB = makeSeededRng("x");
  ok("seeded rng repeats", [rngA(), rngA(), rngA()].join() === [rngB(), rngB(), rngB()].join());
  ok("rng stays in [0,1)", Array.from({ length: 200 }, () => rngA()).every((v) => v >= 0 && v < 1));

  // Bid validation: above cost, at or below ceiling, capacity, integer, pass.
  const o = { index: 0, size: 3, ceiling: 20, cost: 9 };
  ok("bid at cost is invalid", !validateBid(9, o, 24).valid);
  ok("bid cost+1 is valid", validateBid(10, o, 24).valid);
  ok("bid at ceiling is valid", validateBid(20, o, 24).valid);
  ok("bid above ceiling invalid", !validateBid(21, o, 24).valid);
  ok("bid without capacity invalid", !validateBid(10, o, 2).valid);
  ok("non-integer bid invalid", !validateBid(10.5, o, 24).valid);
  ok("pass is not a valid bid", !validateBid(null, o, 24).valid);
  ok("ceiling below cost: no bid can win", !validateBid(8, { size: 5, ceiling: 8, cost: 15 }, 24).valid);

  // A full duel: 60 order rows, 184 hash-chained events, seats swapped.
  const duel = runDuel(BOTS_BY_ID.taktik, BOTS_BY_ID.sprint, "arena-42");
  eq("duel has 60 order rows (30 x 2)", duel.rows.length, 60);
  eq("duel log has 184 events", duel.eventCount, 184);
  ok("replay log has at least 120 events", duel.eventCount >= 120);
  eq("playing 1 seat 0 is bot A", duel.playing1.seat0, "taktik");
  eq("playing 2 seats are swapped", duel.playing2.seat0, "sprint");
  ok("hash chain verifies", verifyEventHashChain(duel.events));
  eq("log hash is the final event hash", duel.logHash, duel.events[183].hash);
  ok("log hash is 16 hex chars", /^[0-9a-f]{16}$/.test(duel.logHash));
  const duel2 = runDuel(BOTS_BY_ID.taktik, BOTS_BY_ID.sprint, "arena-42");
  eq("same seed + bots = same log hash", duel2.logHash, duel.logHash);
  ok("same seed = byte-identical log", exportDuelLogJson(duel2) === exportDuelLogJson(duel));
  ok("different seed = different hash",
    runDuel(BOTS_BY_ID.taktik, BOTS_BY_ID.sprint, "arena-99").logHash !== duel.logHash);
  ok("totals add up over both playings",
    duel.totalA === duel.playing1.score0 + duel.playing2.score1 &&
    duel.totalB === duel.playing1.score1 + duel.playing2.score0);
  ok("winner matches totals",
    duel.winnerId === (duel.totalA > duel.totalB ? "taktik" : duel.totalB > duel.totalA ? "sprint" : ""));
  ok("capacity never negative", duel.rows.every((r) => r.cap0 >= 0 && r.cap1 >= 0));
  ok("capacity never above 24", duel.rows.every((r) => r.cap0 <= 24 && r.cap1 <= 24));
  ok("winner earns bid - cost", duel.rows.every((r) =>
    r.winnerSeat < 0 ? r.earned === 0 :
    r.earned === (r.winnerSeat === 0 ? r.bid0 : r.bid1) - r.cost));
  ok("every winning bid was valid", duel.rows.every((r) =>
    r.winnerSeat < 0 || (r.winnerSeat === 0 ? r.valid0 : r.valid1)));
  ok("lowest valid bid wins (seat 0 on ties)", duel.rows.every((r) => {
    if (!r.valid0 && !r.valid1) return r.winnerSeat === -1;
    if (r.valid0 && !r.valid1) return r.winnerSeat === 0;
    if (!r.valid0 && r.valid1) return r.winnerSeat === 1;
    return r.bid0 <= r.bid1 ? r.winnerSeat === 0 : r.winnerSeat === 1;
  }));
  ok("every row explains why", duel.rows.every((r) => r.why.length > 8));
  ok("unfilled orders counted", duel.stats.unfilled === duel.rows.filter((r) => r.winnerSeat < 0).length);
  ok("order wins per bot add up",
    duel.stats.perBot.taktik.wins + duel.stats.perBot.sprint.wins + duel.stats.unfilled === 60);

  // Export / import round-trip and tamper detection.
  const exported = exportDuelLogJson(duel);
  const imported = importDuelLogJson(exported);
  eq("imported log keeps seed", imported.seed, "arena-42");
  eq("imported log keeps hash", imported.logHash, duel.logHash);
  ok("imported log is verified", imported.verified === true);
  let tamperCaught = false;
  try {
    const bad = JSON.parse(exported); bad.events[10].bid = 999;
    importDuelLogJson(JSON.stringify(bad));
  } catch { tamperCaught = true; }
  ok("tampered log is rejected", tamperCaught);
  let kindCaught = false;
  try { importDuelLogJson('{"kind":"other","rows":[],"events":[]}'); } catch { kindCaught = true; }
  ok("foreign JSON is rejected", kindCaught);

  // Roster: 12 distinct deterministic bots, all bids legal or pass.
  eq("12 built-in bots", ALL_BOTS.length, 12);
  eq("bot ids are unique", new Set(ALL_BOTS.map((b) => b.id)).size, 12);
  for (const bot of ALL_BOTS) {
    const d = runDuel(bot, BOTS_BY_ID.sprint, "roster-check");
    ok(bot.name + " never bids illegally in a duel",
      d.rows.every((r) => {
        const mine = r.seat0Id === bot.id ? [r.bid0, r.valid0] : [r.bid1, r.valid1];
        return mine[0] === null || mine[1];
      }));
  }
  ok("brief bots present: Sprint, Marge, Taktik, Zufall-fix",
    ["sprint", "marge", "taktik", "zufall-fix"].every((id) => BOTS_BY_ID[id]));

  // League: 12 bots, ordered pairs = 132 duels, 3/1/0 points, Elo, playoff.
  const league = runRoundRobinLeague(ALL_BOTS, "league-v3");
  eq("league has 132 duels (12 x 11)", league.duelCount, 132);
  eq("league plays 7,920 orders", league.orderCount, 7920);
  eq("standings list all 12 bots", league.standings.length, 12);
  ok("every bot played 22 duels", league.standings.every((r) => r.played === 22));
  ok("W+D+L = played for everyone",
    league.standings.every((r) => r.wins + r.draws + r.losses === r.played));
  ok("league points = 3W + D",
    league.standings.every((r) => r.leaguePoints === 3 * r.wins + r.draws));
  ok("standings sorted by points then diff", league.standings.every((r, i, a) =>
    i === 0 || a[i - 1].leaguePoints > r.leaguePoints ||
    (a[i - 1].leaguePoints === r.leaguePoints && a[i - 1].diff >= r.diff)));
  eq("total wins = total losses",
    league.standings.reduce((s, r) => s + r.wins, 0),
    league.standings.reduce((s, r) => s + r.losses, 0));
  ok("Elo ratings moved from 1500", league.standings.some((r) => r.elo !== 1500));
  ok("average score is scoreFor / played",
    league.standings.every((r) => Math.abs(r.avgScore - r.scoreFor / r.played) < 1e-9));
  const league2 = runRoundRobinLeague(ALL_BOTS, "league-v3");
  eq("league is deterministic (champion)", league2.standings[0].id, league.standings[0].id);
  eq("league is deterministic (points)", league2.standings[0].leaguePoints, league.standings[0].leaguePoints);
  const playoff = runPlayoffBracket(BOTS_BY_ID, league.standings, "league-v3");
  ok("playoff has 2 semis + final", Boolean(playoff.semi1 && playoff.semi2 && playoff.final));
  ok("playoff champion is a top-4 bot", playoff.topNames.includes(playoff.champion.name));

  // Version comparison: same 3 opponents, same seeds, changed orders listed.
  const pair = BOT_VERSIONS[0];
  const opponents = COMPARE_OPPONENT_IDS.map((id) => BOTS_BY_ID[id]);
  const cmp = compareBotVersions(pair.x, pair.y, opponents, COMPARE_SEEDS);
  eq("comparison has 3 legs", cmp.legs.length, 3);
  ok("comparison seeds are the shared seeds",
    cmp.legs.every((l, i) => l.seed === COMPARE_SEEDS[i]));
  eq("delta = totalY - totalX", cmp.delta, cmp.totalY - cmp.totalX);
  ok("changed orders are listed with bids",
    cmp.changedOrders.every((c) => "xBid" in c && "yBid" in c && c.note.length > 4));
  const cmp2 = compareBotVersions(pair.x, pair.y, opponents, COMPARE_SEEDS);
  eq("comparison is deterministic", cmp2.delta, cmp.delta);
  eq("3 version families shipped", BOT_VERSIONS.length, 3);

  const passed = checks.filter((c) => c.pass).length;
  return { checks, passed, total: checks.length, allPass: passed === checks.length };
}
