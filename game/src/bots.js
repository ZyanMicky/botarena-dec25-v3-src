// The 12 built-in BotArena strategies. A bot is a plain function:
//   bid(state) -> integer bid | null (pass)
// state = { orderIndex, ordersLeft, size, ceiling, cost, costPerUnit,
//           capacityLeft, ownScore, seat, random() }
// A valid bid is an integer above cost, at or below ceiling, with capacity
// enough for the order. Every bot here is deterministic for a given seed.

function clampBid(state, wanted) {
  if (state.capacityLeft < state.size) return null;
  if (state.ceiling <= state.cost) return null;
  const bid = Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(wanted)));
  return bid > state.cost && bid <= state.ceiling ? bid : null;
}
function margin(state) { return state.ceiling - state.cost; }
function scarcity(state) {
  // Capacity per remaining order: below 0.8 the bot must start rationing.
  return state.capacityLeft / Math.max(1, state.ordersLeft);
}

export const sprintBot = {
  id: "sprint", name: "Sprint", color: "#22d3ee", glyph: "SP",
  tagline: "Bids cost+1, wins volume, tiny margin",
  strategy: "Always the lowest legal bid (cost+1). Fills capacity fast, earns 1 per order won.",
  bid: (s) => clampBid(s, s.cost + 1),
};
export const margeBot = {
  id: "marge", name: "Marge", color: "#f59e0b", glyph: "MA",
  tagline: "Bids ceiling-1, only fat margins",
  strategy: "Passes unless the margin is at least 7, then bids ceiling-1 and keeps almost all of it.",
  bid: (s) => (margin(s) >= 7 ? clampBid(s, s.ceiling - 1) : null),
};
export const taktikBot = {
  id: "taktik", name: "Taktik", color: "#a78bfa", glyph: "TA",
  tagline: "Adapts to capacity left vs orders left",
  strategy: "Markup shrinks as capacity gets scarce relative to orders left; passes big orders when rationing.",
  bid: (s) => {
    const sc = scarcity(s);
    if (sc < 0.55 && s.size >= 4) return null;
    const markup = sc > 1.1 ? 2 : sc > 0.8 ? 3 : sc > 0.55 ? 5 : 7;
    return margin(s) >= markup ? clampBid(s, s.cost + markup) : null;
  },
};
export const zufallBot = {
  id: "zufall-fix", name: "Zufall-fix", color: "#34d399", glyph: "ZU",
  tagline: "Seeded pseudo-random, same seed same bids",
  strategy: "Draws a uniform bid in the legal range from the seeded stream; passes 15% of orders.",
  bid: (s) => {
    if (s.ceiling <= s.cost || s.capacityLeft < s.size) return null;
    const r = s.random();
    if (r < 0.15) return null;
    return clampBid(s, s.cost + 1 + Math.floor(s.random() * margin(s)));
  },
};
export const kapitaenBot = {
  id: "kapitaen", name: "Kapitän", color: "#60a5fa", glyph: "KA",
  tagline: "Guards capacity for small orders",
  strategy: "Loves size 1-2 at cost+2, demands a big ceiling before spending 4-5 capacity at once.",
  bid: (s) => {
    if (s.size <= 2) return clampBid(s, s.cost + 2);
    if (s.size === 3) return margin(s) >= 6 ? clampBid(s, s.cost + 4) : null;
    return margin(s) >= 11 ? clampBid(s, s.cost + 6) : null;
  },
};
export const schnapperBot = {
  id: "schnapper", name: "Schnapper", color: "#f472b6", glyph: "SC",
  tagline: "Only bargains: high ceiling per unit",
  strategy: "Bids cost+2 only when ceiling per unit is at least 6.5, otherwise waits for a better order.",
  bid: (s) => (s.ceiling / s.size >= 6.5 ? clampBid(s, s.cost + 2) : null),
};
export const endspurtBot = {
  id: "endspurt", name: "Endspurt", color: "#fb923c", glyph: "EN",
  tagline: "Patient early, all-in for the last 8 orders",
  strategy: "Early: only margin 8+ at cost+5. Last 8 orders: cost+1 on everything it can still carry.",
  bid: (s) => {
    if (s.ordersLeft <= 8) return clampBid(s, s.cost + 1);
    return margin(s) >= 8 ? clampBid(s, s.cost + 5) : null;
  },
};
export const mauerBot = {
  id: "mauer", name: "Mauer", color: "#94a3b8", glyph: "MW",
  tagline: "A wall: margin 10 or nothing",
  strategy: "Passes almost everything; when the margin reaches 10 it bids ceiling-2 and banks it.",
  bid: (s) => (margin(s) >= 10 ? clampBid(s, s.ceiling - 2) : null),
};
export const tempoBot = {
  id: "tempo", name: "Tempo", color: "#2dd4bf", glyph: "TE",
  tagline: "Cost+2 rhythm, rests when capacity is low",
  strategy: "Steady cost+2 while capacity is healthy; below 6 capacity it only takes size 1-2.",
  bid: (s) => {
    if (s.capacityLeft < 6 && s.size > 2) return null;
    return clampBid(s, s.cost + 2);
  },
};
export const spiegelBot = {
  id: "spiegel", name: "Spiegel", color: "#e879f9", glyph: "SG",
  tagline: "Mirrors the midpoint of cost and ceiling",
  strategy: "Bids halfway between cost and ceiling, splitting the margin with the customer.",
  bid: (s) => clampBid(s, s.cost + Math.max(1, Math.floor(margin(s) / 2))),
};
export const sparfuchsBot = {
  id: "sparfuchs", name: "Sparfuchs", color: "#facc15", glyph: "SF",
  tagline: "Thrifty fox: cheap on small, dear on big",
  strategy: "Size 1-2 at cost+1; bigger orders must pay cost+4 and clear a margin of 5.",
  bid: (s) => {
    if (s.size <= 2) return clampBid(s, s.cost + 1);
    return margin(s) >= 5 ? clampBid(s, s.cost + 4) : null;
  },
};
export const risikoBot = {
  id: "risiko", name: "Risiko", color: "#f87171", glyph: "RI",
  tagline: "Coin-flip between sniping and gouging",
  strategy: "Seeded choice each order: snipe at cost+1, gouge at ceiling-3, or skip a huge order.",
  bid: (s) => {
    if (s.ceiling <= s.cost || s.capacityLeft < s.size) return null;
    const r = s.random();
    if (s.size >= 5 && r < 0.4) return null;
    return r < 0.55 ? clampBid(s, s.cost + 1) : clampBid(s, s.ceiling - 3);
  },
};

export const ALL_BOTS = [
  sprintBot, margeBot, taktikBot, zufallBot, kapitaenBot, schnapperBot,
  endspurtBot, mauerBot, tempoBot, spiegelBot, sparfuchsBot, risikoBot,
];
export const BOTS_BY_ID = Object.fromEntries(ALL_BOTS.map((b) => [b.id, b]));

// Version pairs for the comparison screen: same bot, two tunings, run
// against the same three opponents on the same seeds.
export const BOT_VERSIONS = [
  {
    family: "Taktik",
    x: { ...taktikBot, id: "taktik-v1", name: "Taktik v1" },
    y: {
      ...taktikBot, id: "taktik-v2", name: "Taktik v2",
      tagline: "v2: rations earlier, markup +1 when scarce",
      bid: (s) => {
        const sc = scarcity(s);
        if (sc < 0.7 && s.size >= 4) return null;
        if (sc < 0.45 && s.size >= 3) return null;
        const markup = sc > 1.1 ? 2 : sc > 0.8 ? 3 : sc > 0.55 ? 6 : 8;
        return margin(s) >= markup ? clampBid(s, s.cost + markup) : null;
      },
    },
  },
  {
    family: "Sprint",
    x: { ...sprintBot, id: "sprint-v1", name: "Sprint v1" },
    y: {
      ...sprintBot, id: "sprint-v2", name: "Sprint v2",
      tagline: "v2: cost+2 on size 4-5, still cost+1 on small",
      bid: (s) => clampBid(s, s.cost + (s.size >= 4 ? 2 : 1)),
    },
  },
  {
    family: "Marge",
    x: { ...margeBot, id: "marge-v1", name: "Marge v1" },
    y: {
      ...margeBot, id: "marge-v2", name: "Marge v2",
      tagline: "v2: accepts margin 5+, bids ceiling-2",
      bid: (s) => (margin(s) >= 5 ? clampBid(s, s.ceiling - 2) : null),
    },
  },
];
export const COMPARE_OPPONENT_IDS = ["sprint", "marge", "zufall-fix"];
export const COMPARE_SEEDS = ["compare-101", "compare-202", "compare-303"];
