// BotArena duel engine: sealed-bid delivery orders, exactly as the brief states.
// 30 orders per playing, size 1-5, ceiling 8-28, 24 capacity each, cost 3/unit,
// bid valid only above cost and at or below ceiling, lowest valid bid wins,
// seat 0 wins ties (fixed, shown in the UI), winner earns bid - cost,
// the same orders are played twice with seats swapped, higher total wins.

export const ORDERS_PER_PLAYING = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 0;

export function hashSeedToInt(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeSeededRng(seed) {
  let state = hashSeedToInt(seed) || 2654435769;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rng = makeSeededRng("orders:" + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_PLAYING; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: "pass" };
  if (!Number.isInteger(bid)) return { valid: false, reason: "not an integer bid" };
  if (capacityLeft < order.size) return { valid: false, reason: "not enough capacity" };
  if (bid <= order.cost) return { valid: false, reason: "bid not above cost " + order.cost };
  if (bid > order.ceiling) return { valid: false, reason: "bid above ceiling " + order.ceiling };
  return { valid: true, reason: "valid" };
}

export function botVisibleState(order, capacityLeft, ownScore, seat, seed, botId, playing) {
  // A bot sees only the order, the ceiling and its own remaining capacity,
  // plus a deterministic random stream keyed by seed, bot, playing and order.
  const rng = makeSeededRng([seed, botId, playing, order.index].join(":"));
  return {
    orderIndex: order.index,
    ordersLeft: ORDERS_PER_PLAYING - order.index,
    size: order.size,
    ceiling: order.ceiling,
    costPerUnit: COST_PER_UNIT,
    cost: order.cost,
    capacityLeft,
    ownScore,
    seat,
    random: rng,
  };
}

export function hashEventChain(events) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const out = [];
  for (const ev of events) {
    const text = [ev.seq, ev.type, ev.playing, ev.orderIndex, ev.botId, ev.bid,
      ev.winnerId, ev.size, ev.ceiling, ev.scoreA, ev.scoreB, ev.capA, ev.capB].join("|");
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    const hash = ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0"));
    out.push({ ...ev, hash });
  }
  return out;
}

export function verifyEventHashChain(events) {
  const stripped = events.map(({ hash, ...rest }) => rest);
  const rehashed = hashEventChain(stripped);
  return rehashed.every((ev, i) => ev.hash === events[i].hash);
}

function runPlaying(orders, seatBots, seed, playing, seqStart) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rows = [];
  const events = [];
  let seq = seqStart;
  events.push({ seq: seq++, type: "playing-start", playing, orderIndex: -1, botId: "",
    bid: null, winnerId: "", size: 0, ceiling: 0, scoreA: 0, scoreB: 0, capA: 24, capB: 24,
    note: "Playing " + playing + ": " + seatBots[0].name + " in seat 0 (tie priority), " + seatBots[1].name + " in seat 1. Both start with 24 capacity." });
  for (const order of orders) {
    const bids = [null, null];
    const checks = [null, null];
    for (let seat = 0; seat < 2; seat++) {
      const bot = seatBots[seat];
      const state = botVisibleState(order, capacity[seat], score[seat], seat, seed, bot.id, playing);
      let raw = null;
      try { raw = bot.bid(state); } catch { raw = null; }
      bids[seat] = raw === undefined ? null : raw;
      checks[seat] = validateBid(bids[seat], order, capacity[seat]);
      events.push({ seq: seq++, type: "sealed-bid", playing, orderIndex: order.index, botId: bot.id,
        bid: bids[seat], winnerId: "", size: order.size, ceiling: order.ceiling,
        scoreA: score[0], scoreB: score[1], capA: capacity[0], capB: capacity[1],
        note: bot.name + " (seat " + seat + ") " + (bids[seat] === null ? "passes" : "bids " + bids[seat]) +
          " on size " + order.size + " / ceiling " + order.ceiling + " / cost " + order.cost + " — " + checks[seat].reason + "." });
    }
    let winnerSeat = -1;
    let why = "";
    const valid = [checks[0].valid, checks[1].valid];
    if (valid[0] && valid[1]) {
      if (bids[0] < bids[1]) { winnerSeat = 0; why = "lowest valid bid " + bids[0] + " beats " + bids[1]; }
      else if (bids[1] < bids[0]) { winnerSeat = 1; why = "lowest valid bid " + bids[1] + " beats " + bids[0]; }
      else { winnerSeat = TIE_PRIORITY_SEAT; why = "equal bids " + bids[0] + " — fixed seat priority: seat 0 wins ties"; }
    } else if (valid[0] || valid[1]) {
      winnerSeat = valid[0] ? 0 : 1;
      why = "only valid bid (" + bids[winnerSeat] + "); the other " +
        (bids[1 - winnerSeat] === null ? "passed" : "bid was invalid: " + checks[1 - winnerSeat].reason);
    } else {
      why = "no valid bid — order goes to nobody" +
        (order.ceiling <= order.cost ? " (ceiling " + order.ceiling + " is not above cost " + order.cost + ")" : "");
    }
    let earned = 0;
    if (winnerSeat >= 0) {
      earned = bids[winnerSeat] - order.cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += earned;
    }
    const row = {
      playing, orderIndex: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      seat0Id: seatBots[0].id, seat1Id: seatBots[1].id,
      bid0: bids[0], bid1: bids[1], valid0: valid[0], valid1: valid[1],
      winnerSeat, winnerId: winnerSeat >= 0 ? seatBots[winnerSeat].id : "",
      earned, why, score0: score[0], score1: score[1], cap0: capacity[0], cap1: capacity[1],
    };
    rows.push(row);
    events.push({ seq: seq++, type: "resolve", playing, orderIndex: order.index, botId: "",
      bid: null, winnerId: row.winnerId, size: order.size, ceiling: order.ceiling,
      scoreA: score[0], scoreB: score[1], capA: capacity[0], capB: capacity[1],
      note: (winnerSeat >= 0
        ? seatBots[winnerSeat].name + " wins, earns bid " + bids[winnerSeat] + " − cost " + order.cost + " = +" + earned +
          ", capacity left " + capacity[winnerSeat] + "."
        : "Nobody wins this order.") + " Why: " + why + "." });
  }
  events.push({ seq: seq++, type: "playing-end", playing, orderIndex: 30, botId: "",
    bid: null, winnerId: "", size: 0, ceiling: 0, scoreA: score[0], scoreB: score[1],
    capA: capacity[0], capB: capacity[1],
    note: "Playing " + playing + " ends " + score[0] + "–" + score[1] + " (seat 0 – seat 1)." });
  return { rows, events, score, capacity, nextSeq: seq };
}

export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const first = runPlaying(orders, [botA, botB], seed, 1, 0);
  const second = runPlaying(orders, [botB, botA], seed, 2, first.nextSeq);
  const events = hashEventChain([...first.events, ...second.events]);
  const totalA = first.score[0] + second.score[1];
  const totalB = first.score[1] + second.score[0];
  const winnerId = totalA > totalB ? botA.id : totalB > totalA ? botB.id : "";
  const rows = [...first.rows, ...second.rows];
  const stats = duelStats(rows, botA, botB);
  return {
    kind: "botarena-duel", version: 3, seed: String(seed),
    botA: { id: botA.id, name: botA.name }, botB: { id: botB.id, name: botB.name },
    orders, rows, events, eventCount: events.length,
    playing1: { seat0: botA.id, seat1: botB.id, score0: first.score[0], score1: first.score[1] },
    playing2: { seat0: botB.id, seat1: botA.id, score0: second.score[0], score1: second.score[1] },
    totalA, totalB, winnerId,
    winnerName: winnerId === botA.id ? botA.name : winnerId === botB.id ? botB.name : "Draw",
    logHash: events[events.length - 1].hash,
    stats,
  };
}

export function duelStats(rows, botA, botB) {
  const per = {};
  for (const bot of [botA, botB]) per[bot.id] = { wins: 0, bids: 0, passes: 0, invalid: 0, earned: 0, capacitySpent: 0, marginSum: 0 };
  let ties = 0, unfilled = 0, bothValid = 0;
  for (const r of rows) {
    const seats = [
      { id: r.seat0Id, bid: r.bid0, valid: r.valid0 },
      { id: r.seat1Id, bid: r.bid1, valid: r.valid1 },
    ];
    for (const s of seats) {
      if (!per[s.id]) continue;
      if (s.bid === null) per[s.id].passes++;
      else if (s.valid) { per[s.id].bids++; per[s.id].marginSum += s.bid - r.cost; }
      else per[s.id].invalid++;
    }
    if (r.valid0 && r.valid1) { bothValid++; if (r.bid0 === r.bid1) ties++; }
    if (r.winnerSeat < 0) unfilled++;
    else if (per[r.winnerId]) {
      per[r.winnerId].wins++;
      per[r.winnerId].earned += r.earned;
      per[r.winnerId].capacitySpent += r.size;
    }
  }
  return { perBot: per, ties, unfilled, bothValid, totalOrders: rows.length };
}

export function exportDuelLogJson(duel) {
  return JSON.stringify({
    kind: duel.kind, version: duel.version, seed: duel.seed,
    botA: duel.botA, botB: duel.botB, orders: duel.orders,
    rows: duel.rows, events: duel.events,
    totalA: duel.totalA, totalB: duel.totalB, winnerId: duel.winnerId, logHash: duel.logHash,
  }, null, 2);
}

export function importDuelLogJson(text) {
  const data = JSON.parse(text);
  if (data.kind !== "botarena-duel") throw new Error("not a BotArena duel log (kind must be botarena-duel)");
  if (!Array.isArray(data.events) || !Array.isArray(data.rows)) throw new Error("log needs rows[] and events[]");
  if (!verifyEventHashChain(data.events)) throw new Error("hash chain broken: log was edited after export");
  const last = data.events[data.events.length - 1];
  if (!last || last.hash !== data.logHash) throw new Error("logHash does not match the final event hash");
  return { ...data, eventCount: data.events.length, verified: true };
}

export function runRoundRobinLeague(bots, seedPrefix) {
  const table = new Map(bots.map((b) => [b.id, {
    id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, scoreFor: 0, scoreAgainst: 0, elo: 1500, orderWins: 0,
  }]));
  const duels = [];
  let n = 0;
  for (const a of bots) {
    for (const b of bots) {
      if (a.id === b.id) continue;
      n++;
      const duel = runDuel(a, b, seedPrefix + "-" + String(n).padStart(3, "0"));
      duels.push(duel);
      const ta = table.get(a.id), tb = table.get(b.id);
      ta.played++; tb.played++;
      ta.scoreFor += duel.totalA; ta.scoreAgainst += duel.totalB;
      tb.scoreFor += duel.totalB; tb.scoreAgainst += duel.totalA;
      ta.orderWins += duel.stats.perBot[a.id].wins;
      tb.orderWins += duel.stats.perBot[b.id].wins;
      let sa = 0.5;
      if (duel.winnerId === a.id) { ta.wins++; tb.losses++; ta.leaguePoints += 3; sa = 1; }
      else if (duel.winnerId === b.id) { tb.wins++; ta.losses++; tb.leaguePoints += 3; sa = 0; }
      else { ta.draws++; tb.draws++; ta.leaguePoints += 1; tb.leaguePoints += 1; }
      const expectedA = 1 / (1 + Math.pow(10, (tb.elo - ta.elo) / 400));
      const delta = 24 * (sa - expectedA);
      ta.elo += delta; tb.elo -= delta;
    }
  }
  const standings = [...table.values()].map((r) => ({
    ...r, avgScore: r.played ? r.scoreFor / r.played : 0,
    diff: r.scoreFor - r.scoreAgainst, elo: Math.round(r.elo),
  })).sort((x, y) => y.leaguePoints - x.leaguePoints || y.diff - x.diff || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  standings.forEach((r, i) => { r.rank = i + 1; });
  return { standings, duels, duelCount: duels.length, orderCount: duels.length * 60 };
}

export function runPlayoffBracket(botsById, standings, seedPrefix) {
  const top = standings.slice(0, 4).map((r) => botsById[r.id]);
  const semi1 = runDuel(top[0], top[3], seedPrefix + "-semi1");
  const semi2 = runDuel(top[1], top[2], seedPrefix + "-semi2");
  const finalist1 = semi1.winnerId === top[3].id ? top[3] : top[0];
  const finalist2 = semi2.winnerId === top[2].id ? top[2] : top[1];
  const final = runDuel(finalist1, finalist2, seedPrefix + "-final");
  const champion = final.winnerId === finalist2.id ? finalist2 : finalist1;
  return { semi1, semi2, final, champion, topNames: top.map((b) => b.name) };
}

export function compareBotVersions(versionX, versionY, opponents, seeds) {
  const legs = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, draws = 0;
  opponents.forEach((opp, oi) => {
    const seed = seeds[oi % seeds.length];
    const duelX = runDuel(versionX, opp, seed);
    const duelY = runDuel(versionY, opp, seed);
    totalX += duelX.totalA; totalY += duelY.totalA;
    if (duelX.winnerId === versionX.id) winsX++; else if (duelX.winnerId === opp.id) {} else draws++;
    if (duelY.winnerId === versionY.id) winsY++;
    legs.push({
      opponent: opp.name, opponentId: opp.id, seed,
      xScore: duelX.totalA, xAgainst: duelX.totalB, xResult: duelX.winnerId === versionX.id ? "W" : duelX.winnerId === opp.id ? "L" : "D",
      yScore: duelY.totalA, yAgainst: duelY.totalB, yResult: duelY.winnerId === versionY.id ? "W" : duelY.winnerId === opp.id ? "L" : "D",
      delta: duelY.totalA - duelX.totalA, hashX: duelX.logHash, hashY: duelY.logHash,
    });
    duelX.rows.forEach((rx, i) => {
      const ry = duelY.rows[i];
      const xBid = rx.seat0Id === versionX.id ? rx.bid0 : rx.bid1;
      const yBid = ry.seat0Id === versionY.id ? ry.bid0 : ry.bid1;
      const xWon = rx.winnerId === versionX.id, yWon = ry.winnerId === versionY.id;
      if (xBid !== yBid || xWon !== yWon) {
        changedOrders.push({
          opponent: opp.name, seed, playing: rx.playing, orderIndex: rx.orderIndex,
          size: rx.size, ceiling: rx.ceiling, cost: rx.cost,
          xBid, yBid, xWon, yWon,
          note: "bid " + (xBid ?? "pass") + " → " + (yBid ?? "pass") + ", " +
            (xWon === yWon ? "same winner" : yWon ? "Y now wins it" : "Y now loses it"),
        });
      }
    });
  });
  return {
    versionX: { id: versionX.id, name: versionX.name },
    versionY: { id: versionY.id, name: versionY.name },
    legs, changedOrders, totalX, totalY, delta: totalY - totalX, winsX, winsY,
  };
}
