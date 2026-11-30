// Token launch radar — entrypoint.
//
// Reads the sealed snapshot, builds the 200-row board with lib/model.ts,
// writes board.json and the dashboard's data into the output directory,
// copies dashboard/ and screenshots/ there, and writes dossier.json with
// the kit's buildDossier. Standard library only; deterministic: the same
// input bytes always produce the same output bytes (no clock, no random).
//
// Usage:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
// The grader runs it with --input /input/snapshot.json and /output as the
// output directory (or MAKEFUN_OUTPUT_DIR when that is set).

import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard, buildDashboardData } from './lib/model.ts';
import type { Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

function parseArgs(argv: string[]): { input: string } {
  let input = '/input/snapshot.json';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input' && i + 1 < argv.length) {
      input = argv[i + 1];
      i++;
    }
  }
  return { input };
}

function main(): void {
  const { input } = parseArgs(process.argv.slice(2));
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const repoRoot = dirname(fileURLToPath(import.meta.url));

  const snapshot = JSON.parse(readFileSync(input, 'utf8')) as Snapshot;
  const board = buildBoard(snapshot);

  mkdirSync(join(outDir, 'dashboard'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });

  // board.json — fixed key order, fixed formatting, no timestamps.
  writeFileSync(join(outDir, 'board.json'), JSON.stringify(board, null, 2) + '\n', 'utf8');

  // dashboard/: copy the page's source, then write the generated data file.
  for (const name of readdirSync(join(repoRoot, 'dashboard'))) {
    if (name === 'z-data.js') continue;
    copyFileSync(join(repoRoot, 'dashboard', name), join(outDir, 'dashboard', name));
  }
  writeFileSync(join(outDir, 'dashboard', 'z-data.js'), buildDashboardData(board), 'utf8');

  // screenshots/: copy verbatim.
  for (const name of readdirSync(join(repoRoot, 'screenshots'))) {
    copyFileSync(join(repoRoot, 'screenshots', name), join(outDir, 'screenshots', name));
  }

  // dossier.json — byte for byte what buildDossier writes from the output.
  const dossier = buildDossier(outDir, { text_max_bytes: 65536 });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  console.log(
    `token-radar: ${board.rows.length} rows, top ${board.rows[0].slug} ` +
      `$${board.rows[0].implied_value_usd}, wrote ${outDir}`,
  );
}

main();
