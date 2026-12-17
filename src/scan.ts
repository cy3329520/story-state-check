import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Chapter } from './core.js';

/** Natural sort so chapter2 comes before chapter10. */
export function compareChapterNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function chapterTitle(text: string, file: string): string {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    return trimmed.replace(/^#+\s*/, '').slice(0, 80);
  }
  return basename(file);
}

/**
 * Read every .md / .txt file in a directory as a chapter, in filename
 * (natural) order. Throws when the directory is missing or has no chapters.
 */
export async function scanChapters(dir: string): Promise<Chapter[]> {
  let info;
  try {
    info = await stat(dir);
  } catch {
    throw new Error(`chapter directory not found: ${dir}`);
  }
  if (!info.isDirectory()) throw new Error(`not a directory: ${dir}`);

  const entries = await readdir(dir);
  const files = entries
    .filter((name) => /\.(md|markdown|txt)$/i.test(name))
    .sort(compareChapterNames);
  if (files.length === 0) {
    throw new Error(`no .md/.txt chapter files found in ${dir}`);
  }

  const chapters: Chapter[] = [];
  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    const text = await readFile(join(dir, file), 'utf8');
    chapters.push({ index, file, title: chapterTitle(text, file), text });
  }
  return chapters;
}
