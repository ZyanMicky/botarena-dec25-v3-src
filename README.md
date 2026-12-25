# BotArena v3 — 12 bots, 30 orders ×2, 184-event hash-chained replay, 132-duel league + playoff

[![make.fun](https://img.shields.io/badge/make.fun-u--freigeist--build--botarena--a--replayable--duel--arena--99ce2e6b-22d3ee)](https://make.fun/c/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![repo](https://img.shields.io/badge/GitHub-ZyanMicky%2Fbotarena--dec25--v3--src-181717)](https://github.com/ZyanMicky/botarena-dec25-v3-src)

A complete, offline browser app where autonomous bot strategies duel over
sealed-bid delivery orders. Watch a live duel order by order, replay any
finished duel from its seed through a 184-event hash-chained log, run a
12-bot round-robin league (132 duels, 7,920 orders) with a top-4 playoff,
and compare two versions of a bot on identical opponents and seeds.

## Open the app (no build step, no network)

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Or serve `game/` with any static HTTP server and open `game/index.html`.
Everything is plain HTML/CSS/ES modules — no dependencies, no external
fonts, no network requests, no wallet, no sign-in.

## The duel rules (exactly as briefed)

- A duel is **30 delivery orders** per playing; each order needs **1–5
  capacity units** and has a price ceiling of **8–28 points**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the size, the ceiling and their own
  remaining capacity, and submit one hidden integer bid or pass.
- A bid is valid only **above the bot's cost (3 points per unit)**, **not
  above the ceiling**, with enough capacity left. An order with no valid
  bid goes to nobody.
- The **lowest valid bid wins**; on equal bids the fixed seat priority
  decides — **seat 0 wins ties** (shown on every screen).
- The winner spends the capacity and earns **bid − cost**.
- The same 30 orders are played **twice with the seats swapped** (each bot
  restarts on 24 capacity). Higher total score wins; equal totals draw.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward/back (or ←/→ keys) through all 60 orders with both sealed bids,
   the winner, capacity left, running score, a momentum bar, the next
   sealed order, and a 60-pip order track. Seed and duel-log hash are
   shown large.
2. **Replay** — reopen any finished duel from its seed and step through
   all **184 events** (sealed bid, sealed bid, resolve × 60 orders, plus
   playing markers). Every event explains why the order was won or lost;
   the hash chain is verified live and the seed + log hash are set in
   52px type.
3. **Leaderboard** — round-robin of all **12 built-in bots** (each pair,
   both seat orders = **132 duels**), with wins/draws/losses, league
   points (3 per win, 1 per draw), average score, score diff, order wins
   and Elo, plus a top-4 playoff bracket (2 semis + final) and the full
   bot roster.
4. **Version comparison** — bot version X vs Y (Taktik, Sprint or Marge
   v1/v2) against the **same three opponents on the same seeds**, with the
   score delta per leg and every order where the bid or winner changed.
5. **Developer** — the bot interface, how to add a bot, JSON export/import
   of a full duel log (hash chain re-verified on import, tampering
   rejected), the 12 strategy cards, and a one-click self-test.

## The 12 built-in bots (all deterministic)

Sprint (cost+1 volume) · Marge (ceiling−1, fat margins only) · Taktik
(adapts to capacity vs orders left) · Zufall-fix (seeded pseudo-random) ·
Kapitän (guards capacity for small orders) · Schnapper (high ceiling per
unit only) · Endspurt (patient early, all-in late) · Mauer (margin 10 or
nothing) · Tempo (steady cost+2) · Spiegel (midpoint of cost and ceiling)
· Sparfuchs (cheap on small, dear on big) · Risiko (snipe or gouge).

## Bot interface — add your own bot

A bot is a JavaScript function that receives the visible state and returns
an integer bid or `null` to pass:

```js
function myBot(state) {
  // state = { orderIndex, ordersLeft, size, ceiling, cost, costPerUnit,
  //           capacityLeft, ownScore, seat, random() }
  // random() is a seeded stream: same seed + same bots = same duel log.
  if (state.capacityLeft < state.size) return null;
  if (state.ceiling <= state.cost) return null; // pass: no legal bid
  return state.cost + 2; // integer, above cost, at or below ceiling
}
```

Register it in `game/src/bots.js` as
`{ id, name, color, glyph, tagline, strategy, bid: myBot }` and add it to
`ALL_BOTS` — the arena, replay, league, playoff and comparison pick it up
automatically.

## Duel log JSON export / import

`exportDuelLogJson(duel)` (in `game/src/engine.js`) serialises the seed,
both bots, all 30 orders, 60 order rows and 184 hash-chained events.
`importDuelLogJson(text)` parses it back and **re-verifies the hash chain
and the final log hash**, rejecting any edited log. The Replay and
Developer screens expose both.

## Determinism

The same seed and the same two bots always produce exactly the same duel
log, byte for byte: order generation, bot randomness and the event hash
chain are all seeded. `node selftest.mjs` proves it (79 checks: rules
fidelity, bid validation, seat swap, hash chain, export/import tamper
detection, league maths, version comparison).

## Layout

- `game/index.html`, `game/style.css` — the app shell
- `game/src/engine.js` — duel engine, hash chain, league, playoff, compare, log export/import
- `game/src/bots.js` — the 12 strategies + 3 version pairs
- `game/src/app.js` — the five screens
- `game/src/selftest.js` — 79-check self-test (also on the Developer screen)
- `main.ts` — writes `game/`, `screenshots/` and `dossier.json` to `$MAKEFUN_OUTPUT_DIR`
- `serve.ts` — local static server · `selftest.mjs` — CLI self-test runner

MIT licensed. Built for make.fun — try it with referral `3p4skphc`:
https://make.fun/?ref=3p4skphc
