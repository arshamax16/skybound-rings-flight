// Skybound Rings hand-in program.
//
// Copies the static game and its screenshots from this repository into the
// output directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere),
// then writes dossier.json with the kit's buildDossier so the judge sees
// exactly the files that were handed in. No network, no dependencies
// beyond Node 22 itself and the vendored kit library.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The grader owns /output itself, so empty its contents instead of
// removing the directory (rmdir on it fails for the grader user).
mkdirSync(outputDir, { recursive: true });
for (const entry of readdirSync(outputDir)) {
  rmSync(join(outputDir, entry), { recursive: true, force: true });
}

for (const part of ['game', 'screenshots']) {
  const from = join(repoDir, part);
  if (!existsSync(from)) {
    throw new Error(`missing ${part}/ in the repository`);
  }
  cpSync(from, join(outputDir, part), { recursive: true });
}

// Caps from the competition rules: 160 KiB of source text in the dossier,
// at most 4 screenshots of at most 256 KiB each.
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 }
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);

const shotCount = readdirSync(join(outputDir, 'screenshots')).length;
const gameFiles = readdirSync(join(outputDir, 'game'), { recursive: true }).length;
console.log(`Skybound Rings: game/ (${gameFiles} entries) + ${shotCount} screenshots + dossier.json (${dossier.length} bytes) -> ${outputDir}`);
