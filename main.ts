// Emberfall Tactics — Make.fun submission packager (Node 22 stdlib + erasable TypeScript).
//
// Stages the static Emberfall Tactics browser build (the 12x9 tactical RPG in game/)
// and its four deterministic campaign captures (screenshots/) into MAKEFUN_OUTPUT_DIR
// (or /output by default) in code-unit sorted order, then generates dossier.json via
// vendor/makefun-game.ts using the bounty's exact size and count caps.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

/**
 * Bounty caps enforced when assembling the Emberfall Tactics dossier:
 * - text_max_bytes: 160 KiB cap on the combined source listing in dossier.json
 * - screenshots: up to 4 PNG/JPEG renders (cover, skill AoE, campaign map, victory), 256 KiB each
 * - game_max_files / game_max_bytes / game_path_max_bytes: static bundle bounds for game/
 */
const EMBERFALL_DOSSIER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Code-unit comparator so traversal order is identical across locales and platforms. */
function compareCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Resolve the target output directory from MAKEFUN_OUTPUT_DIR or fall back to /output. */
function resolveOutputDir(): string {
  const configured = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  return resolve(configured && configured.length > 0 ? configured : '/output');
}

interface CopyStats {
  files: number;
  directories: number;
}

/**
 * Recursively copies a source tree into dstDir using deterministic code-unit ordering.
 * Rejects symlinks or special files early to mirror vendor/makefun-game.ts rules.
 */
function copyDirectorySorted(
  srcDir: string,
  dstDir: string,
  label: string,
  skipDotfiles: boolean,
): CopyStats {
  const stats: CopyStats = { files: 0, directories: 0 };

  if (!existsSync(srcDir) || !lstatSync(srcDir).isDirectory()) {
    return stats;
  }

  // Avoid deleting the source tree if the caller targets the repository root directly.
  if (resolve(srcDir) === resolve(dstDir)) {
    return stats;
  }

  if (existsSync(dstDir)) {
    rmSync(dstDir, { recursive: true, force: true });
  }
  mkdirSync(dstDir, { recursive: true });

  const walk = (rel: string): void => {
    const currentSrc = rel === '' ? srcDir : join(srcDir, rel);
    const currentDst = rel === '' ? dstDir : join(dstDir, rel);
    const entries = readdirSync(currentSrc, { withFileTypes: true }).sort((a, b) =>
      compareCodeUnit(a.name, b.name),
    );

    for (const entry of entries) {
      if (skipDotfiles && entry.name.startsWith('.')) {
        continue;
      }

      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      const childSrc = join(currentSrc, entry.name);
      const childDst = join(currentDst, entry.name);
      const st = lstatSync(childSrc);

      if (st.isDirectory()) {
        mkdirSync(childDst, { recursive: true });
        stats.directories++;
        walk(childRel);
      } else if (st.isFile()) {
        copyFileSync(childSrc, childDst);
        stats.files++;
      } else {
        throw new DossierError(
          `${label}/${childRel}: symbolic link or special file cannot be staged for Emberfall Tactics`,
        );
      }
    }
  };

  walk('');
  return stats;
}

/** Build a structured diagnostic report when buildDossier refuses the Emberfall Tactics bundle. */
function formatRefusalReport(err: DossierError, outputDir: string, caps: DossierCaps): string {
  const limitName = err.limit ?? 'input_validation';
  let hint = 'Verify that game/index.html and 3-4 PNG/JPEG renders in screenshots/ are present and valid.';

  if (err.limit === 'screenshots.max' || err.limit === 'screenshots.max_bytes') {
    hint = 'Check screenshots/ against shots.json (at most 4 PNG/JPEG files, each <= 262144 bytes).';
  } else if (err.limit === 'text_max_bytes') {
    hint = 'Reduce total Emberfall Tactics source text under game/ or raise text_max_bytes if permitted.';
  } else if (
    err.limit === 'game_max_files' ||
    err.limit === 'game_max_bytes' ||
    err.limit === 'game_path_max_bytes'
  ) {
    hint = 'Ensure game/ stays within 993 entries, 50331648 total bytes, and 1000-byte relative paths.';
  }

  return [
    '=== Emberfall Tactics — Dossier Refusal Report ===',
    `Status: REFUSED (${err.name})`,
    `Output: ${outputDir}`,
    `Limit:  ${limitName}`,
    `Reason: ${err.message}`,
    'Caps:',
    `  text_max_bytes:      ${caps.text_max_bytes}`,
    `  screenshots.max:     ${caps.screenshots?.max ?? 'default'}`,
    `  screenshots.bytes:   ${caps.screenshots?.max_bytes ?? 'default'}`,
    `  game_max_files:      ${caps.game_max_files ?? 'none'}`,
    `  game_max_bytes:      ${caps.game_max_bytes ?? 'none'}`,
    `  game_path_max_bytes: ${caps.game_path_max_bytes ?? 'none'}`,
    `Hint:   ${hint}`,
    '==================================================',
    '',
  ].join('\n');
}

function main(): void {
  const repoRoot = dirname(fileURLToPath(import.meta.url));
  const outputDir = resolveOutputDir();
  const dossierPath = join(outputDir, 'dossier.json');

  mkdirSync(outputDir, { recursive: true });

  // Clear any previous dossier.json so a refusal never leaves stale output behind.
  if (existsSync(dossierPath)) {
    rmSync(dossierPath, { force: true });
  }

  try {
    // Stage the Emberfall Tactics HTML5 Canvas game bundle and deterministic screenshots.
    const gameStats = copyDirectorySorted(
      join(repoRoot, 'game'),
      join(outputDir, 'game'),
      'game',
      false,
    );
    const shotStats = copyDirectorySorted(
      join(repoRoot, 'screenshots'),
      join(outputDir, 'screenshots'),
      'screenshots',
      true,
    );

    // Build canonical makefun/dossier/v1 JSON bytes from the staged output directory.
    const dossierBytes = buildDossier(outputDir, EMBERFALL_DOSSIER_CAPS);
    writeFileSync(dossierPath, dossierBytes);

    process.stdout.write(
      `Emberfall Tactics staged to ${outputDir} ` +
        `(game: ${gameStats.files} files / ${gameStats.directories} dirs, ` +
        `screenshots: ${shotStats.files} files, ` +
        `dossier.json: ${dossierBytes.byteLength} bytes)\n`,
    );
  } catch (err: unknown) {
    if (err instanceof DossierError) {
      process.stderr.write(formatRefusalReport(err, outputDir, EMBERFALL_DOSSIER_CAPS));
      process.exitCode = 1;
      return;
    }

    const message = err instanceof Error ? err.stack || err.message : String(err);
    process.stderr.write(`Emberfall Tactics packaging failed: ${message}\n`);
    process.exitCode = 1;
  }
}

main();
