// BotArena v3 entrypoint (Node 22, standard library only).
// Copies game/ (12-bot sealed-bid duel arena, static, offline) and
// screenshots/ to $MAKEFUN_OUTPUT_DIR (or /output in the grader) and writes
// dossier.json with the vendored make.fun game library, unchanged.
// Run locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the app: node serve.ts  ->  http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Authored BotArena manifest: printed so a local run shows exactly which
// arena is being handed in (12 bots, 132-duel league, 184-event replay).
const BOTARENA_MANIFEST = {
  title: 'BotArena v3 — 12 bots, 30 orders x2, 184-event hash-chained replay, 132-duel league + playoff',
  bots: ['Sprint', 'Marge', 'Taktik', 'Zufall-fix', 'Kapitän', 'Schnapper',
    'Endspurt', 'Mauer', 'Tempo', 'Spiegel', 'Sparfuchs', 'Risiko'],
  screens: ['arena', 'replay', 'leaderboard', 'version-compare', 'developer'],
  rules: '30 orders, size 1-5, ceiling 8-28, 24 capacity, cost 3/unit, lowest valid bid wins, seat 0 tie priority, seats swapped',
  screenshots: ['1-arena.jpg', '2-replay.jpg', '3-leaderboard.jpg', '4-compare.jpg'],
};
function printBotArenaManifest(): void {
  console.log('BotArena v3: ' + BOTARENA_MANIFEST.title);
  console.log('  bots (' + BOTARENA_MANIFEST.bots.length + '): ' + BOTARENA_MANIFEST.bots.join(', '));
  console.log('  screens: ' + BOTARENA_MANIFEST.screens.join(' · '));
  console.log('  rules: ' + BOTARENA_MANIFEST.rules);
}
printBotArenaManifest();

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log('dossier.json written: ' + Buffer.byteLength(dossier) + ' bytes (cap ' +
    Math.min(1572864, DOSSIER_MAX_BYTES) + ', max ' + DOSSIER_MAX_IMAGES + ' screenshots)');
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written: buildDossier refuses this entry: ' + err.message);
  process.exitCode = 1;
}
