// CLI runner for the BotArena self-test (same checks as the Developer screen).
// Usage: node selftest.mjs   (exit 1 if any check fails)
import { runBotArenaSelfTests } from "./game/src/selftest.js";
import { runDuel, runRoundRobinLeague } from "./game/src/engine.js";
import { ALL_BOTS, BOTS_BY_ID } from "./game/src/bots.js";

const result = runBotArenaSelfTests();
for (const check of result.checks) {
  console.log((check.pass ? "PASS" : "FAIL") + "  " + check.name);
}
const duel = runDuel(BOTS_BY_ID.taktik, BOTS_BY_ID.sprint, "arena-42");
const league = runRoundRobinLeague(ALL_BOTS, "league-v3");
console.log("---");
console.log("selftest: " + result.passed + "/" + result.total + " passed");
console.log("sample duel arena-42: Taktik " + duel.totalA + " - " + duel.totalB +
  " Sprint, winner " + duel.winnerName + ", " + duel.eventCount + " events, hash " + duel.logHash);
console.log("league: " + league.duelCount + " duels, " + league.orderCount +
  " orders, leader " + league.standings[0].name + " (" + league.standings[0].leaguePoints + " pts)");
if (!result.allPass) process.exit(1);
