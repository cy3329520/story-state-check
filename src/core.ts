import { NUMBER_PATTERN, parseNumber } from './numbers.js';

export type FieldType = 'monotonic' | 'balance' | 'level' | 'count';
export type Severity = 'error' | 'warning' | 'info';

export interface FieldConfig {
  /** Canonical field name shown in reports, e.g. "余额". */
  name: string;
  /** Other words the text uses for this field, e.g. ["存款", "账户余额"]. */
  aliases?: string[];
  type: FieldType;
  /**
   * Optional custom regex (as a string) with one capture group holding the
   * numeric text. Applied per line, globally. Overrides the built-in
   * alias-based extraction for this field.
   */
  pattern?: string;
  /** Absolute change above which a balance/count jump is reported. */
  jumpThreshold?: number;
  /** Regex strings; lines matching any of them are skipped for this field. */
  ignore?: string[];
}

export interface CheckOptions {
  /** Default absolute jump threshold for balance fields. */
  balanceJumpThreshold?: number;
  /** Chapters without a mention before a stale reminder. Default 10. 0 disables. */
  staleChapters?: number;
  /**
   * same-chapter inconsistency mode:
   *  - "directional" (default): flag decreases of monotonic/level fields and
   *    A→B→A oscillation of balance/count fields within one chapter.
   *  - "strict": flag any chapter where a field takes 2+ distinct values.
   */
  sameChapter?: 'directional' | 'strict';
  /** Regex strings; matching lines are skipped for every field. */
  ignorePatterns?: string[];
}

export interface StoryConfig {
  fields: FieldConfig[];
  options?: CheckOptions;
}

export interface Chapter {
  /** 0-based position in reading order. */
  index: number;
  file: string;
  title: string;
  text: string;
}

export interface Mention {
  field: string;
  value: number;
  raw: string;
  chapterIndex: number;
  chapterFile: string;
  /** 1-based line number within the chapter file. */
  line: number;
  excerpt: string;
}

export interface Issue {
  severity: Severity;
  rule: string;
  field: string;
  chapterIndex: number | null;
  chapterFile: string | null;
  message: string;
  values?: number[];
}

export interface AnalysisResult {
  chapters: { index: number; file: string; title: string }[];
  fields: { name: string; type: FieldType }[];
  mentions: Mention[];
  timeline: Record<string, Mention[]>;
  issues: Issue[];
  summary: { chapters: number; mentions: number; errors: number; warnings: number; infos: number };
}

const FIELD_TYPES: FieldType[] = ['monotonic', 'balance', 'level', 'count'];

export function validateConfig(input: unknown): StoryConfig {
  if (typeof input !== 'object' || input === null) {
    throw new Error('config must be a JSON object');
  }
  const config = input as StoryConfig;
  if (!Array.isArray(config.fields) || config.fields.length === 0) {
    throw new Error('config.fields must be a non-empty array');
  }
  const seen = new Set<string>();
  for (const field of config.fields) {
    if (!field || typeof field.name !== 'string' || !field.name.trim()) {
      throw new Error('every field needs a non-empty "name"');
    }
    if (seen.has(field.name)) throw new Error(`duplicate field name: ${field.name}`);
    seen.add(field.name);
    if (!FIELD_TYPES.includes(field.type)) {
      throw new Error(
        `field "${field.name}": type must be one of ${FIELD_TYPES.join(' | ')} (got ${JSON.stringify(field.type)})`,
      );
    }
    if (field.aliases !== undefined && !Array.isArray(field.aliases)) {
      throw new Error(`field "${field.name}": aliases must be an array of strings`);
    }
    if (field.pattern !== undefined) {
      try {
        new RegExp(field.pattern);
      } catch (err) {
        throw new Error(`field "${field.name}": invalid pattern regex: ${(err as Error).message}`);
      }
    }
    for (const pattern of [...(field.ignore ?? []), ...(config.options?.ignorePatterns ?? [])]) {
      try {
        new RegExp(pattern);
      } catch (err) {
        throw new Error(`invalid ignore regex ${JSON.stringify(pattern)}: ${(err as Error).message}`);
      }
    }
  }
  return config;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Connector words allowed between a field name and its value. */
const CONNECTORS = String.raw`[\s:：=为是达到提升至升到涨到变为变成共计合计约有还剩剩下仅只的已]*`;

interface RawHit {
  value: number;
  raw: string;
  start: number;
}

function hitsOnLine(field: FieldConfig, line: string): RawHit[] {
  const hits: RawHit[] = [];

  if (field.pattern) {
    const regex = new RegExp(field.pattern, 'g');
    for (const match of line.matchAll(regex)) {
      const captured = match[1];
      if (captured === undefined) continue;
      const value = parseNumber(captured);
      if (!Number.isNaN(value)) hits.push({ value, raw: captured, start: match.index });
    }
    return hits;
  }

  const names = [field.name, ...(field.aliases ?? [])]
    .filter((n, idx, arr) => n && arr.indexOf(n) === idx)
    // Longest first so 账户余额 wins over 余额 at the same position.
    .sort((a, b) => b.length - a.length);

  for (const name of names) {
    const escaped = escapeRegExp(name);
    // Forward: 余额：129.5万 / 体质达到240 / 等级为十一
    const forward = new RegExp(`${escaped}${CONNECTORS}(${NUMBER_PATTERN})`, 'g');
    for (const match of line.matchAll(forward)) {
      const value = parseNumber(match[1]);
      if (!Number.isNaN(value)) hits.push({ value, raw: match[1], start: match.index });
    }
    // Reverse, adjacent only: 11级 / 二阶 / 129万余额
    const reverse = new RegExp(`(${NUMBER_PATTERN})${escaped}`, 'g');
    for (const match of line.matchAll(reverse)) {
      const value = parseNumber(match[1]);
      if (!Number.isNaN(value)) hits.push({ value, raw: match[1], start: match.index });
    }
  }

  // De-duplicate overlapping hits (same value at nearly the same spot,
  // e.g. matched via both the name and a longer alias).
  hits.sort((a, b) => a.start - b.start);
  const deduped: RawHit[] = [];
  for (const hit of hits) {
    const dupe = deduped.some(
      (kept) => kept.value === hit.value && Math.abs(kept.start - hit.start) <= 8,
    );
    if (!dupe) deduped.push(hit);
  }
  return deduped;
}

export function extractMentions(chapters: Chapter[], config: StoryConfig): Mention[] {
  const globalIgnore = (config.options?.ignorePatterns ?? []).map((p) => new RegExp(p));
  const mentions: Mention[] = [];

  for (const chapter of chapters) {
    const lines = chapter.text.split(/\r?\n/);
    lines.forEach((line, lineIdx) => {
      if (globalIgnore.some((re) => re.test(line))) return;
      for (const field of config.fields) {
        const fieldIgnore = (field.ignore ?? []).map((p) => new RegExp(p));
        if (fieldIgnore.some((re) => re.test(line))) continue;
        for (const hit of hitsOnLine(field, line)) {
          mentions.push({
            field: field.name,
            value: hit.value,
            raw: hit.raw,
            chapterIndex: chapter.index,
            chapterFile: chapter.file,
            line: lineIdx + 1,
            excerpt: line.trim().slice(0, 120),
          });
        }
      }
    });
  }

  return mentions.sort(
    (a, b) => a.chapterIndex - b.chapterIndex || a.line - b.line,
  );
}

function formatValue(value: number): string {
  return Number.isInteger(value) ? value.toLocaleString('en-US') : String(value);
}

export function checkMentions(
  chapters: Chapter[],
  config: StoryConfig,
  mentions: Mention[],
): Issue[] {
  const issues: Issue[] = [];
  const staleLimit = config.options?.staleChapters ?? 10;
  const sameChapterMode = config.options?.sameChapter ?? 'directional';

  for (const field of config.fields) {
    const own = mentions.filter((m) => m.field === field.name);

    if (own.length === 0) {
      issues.push({
        severity: 'warning',
        rule: 'never-mentioned',
        field: field.name,
        chapterIndex: null,
        chapterFile: null,
        message: `field "${field.name}" was never found — check its name/aliases or pattern`,
      });
      continue;
    }

    // Sequential rules across the whole timeline.
    for (let i = 1; i < own.length; i++) {
      const prev = own[i - 1];
      const cur = own[i];
      const where = `chapter ${cur.chapterIndex + 1} (${cur.chapterFile}:${cur.line})`;

      if ((field.type === 'monotonic' || field.type === 'level') && cur.value < prev.value) {
        issues.push({
          severity: 'error',
          rule: field.type === 'level' ? 'level-decrease' : 'monotonic-decrease',
          field: field.name,
          chapterIndex: cur.chapterIndex,
          chapterFile: cur.chapterFile,
          message:
            `${field.name} went down from ${formatValue(prev.value)} ` +
            `(chapter ${prev.chapterIndex + 1}) to ${formatValue(cur.value)} in ${where}`,
          values: [prev.value, cur.value],
        });
      }

      if (field.type === 'balance' || field.type === 'count') {
        const diff = Math.abs(cur.value - prev.value);
        const threshold =
          field.jumpThreshold ??
          config.options?.balanceJumpThreshold ??
          (field.type === 'count'
            ? Math.max(10, Math.abs(prev.value) * 2)
            : Math.max(1000, Math.abs(prev.value) * 0.5));
        if (diff > threshold && prev.chapterIndex !== cur.chapterIndex) {
          issues.push({
            severity: 'warning',
            rule: 'balance-jump',
            field: field.name,
            chapterIndex: cur.chapterIndex,
            chapterFile: cur.chapterFile,
            message:
              `${field.name} jumped from ${formatValue(prev.value)} ` +
              `(chapter ${prev.chapterIndex + 1}) to ${formatValue(cur.value)} in ${where} ` +
              `(change ${formatValue(diff)} > threshold ${formatValue(threshold)}); ` +
              `check the text explains where it came from / went`,
            values: [prev.value, cur.value],
          });
        }
      }

      if (field.type === 'count' && cur.value < 0) {
        issues.push({
          severity: 'error',
          rule: 'count-negative',
          field: field.name,
          chapterIndex: cur.chapterIndex,
          chapterFile: cur.chapterFile,
          message: `${field.name} is negative (${formatValue(cur.value)}) in ${where}`,
          values: [cur.value],
        });
      }
    }

    // Same-chapter consistency.
    const byChapter = new Map<number, Mention[]>();
    for (const mention of own) {
      const list = byChapter.get(mention.chapterIndex) ?? [];
      list.push(mention);
      byChapter.set(mention.chapterIndex, list);
    }
    for (const [chapterIndex, list] of byChapter) {
      if (list.length < 2) continue;
      const values = list.map((m) => m.value);
      const distinct = [...new Set(values)];
      if (distinct.length < 2) continue;

      let inconsistent = false;
      if (sameChapterMode === 'strict') {
        inconsistent = true;
      } else if (field.type === 'monotonic' || field.type === 'level') {
        inconsistent = values.some((v, idx) => idx > 0 && v < values[idx - 1]);
      } else {
        // balance/count may legitimately change mid-chapter, but returning
        // to an earlier value (A→B→A) usually means a stale copy-paste.
        const seen = new Set<number>();
        for (let idx = 0; idx < values.length; idx++) {
          if (idx > 0 && values[idx] !== values[idx - 1] && seen.has(values[idx])) {
            inconsistent = true;
          }
          seen.add(values[idx]);
        }
      }

      if (inconsistent) {
        issues.push({
          severity: 'warning',
          rule: 'same-chapter-inconsistent',
          field: field.name,
          chapterIndex,
          chapterFile: list[0].chapterFile,
          message:
            `${field.name} takes inconsistent values within chapter ${chapterIndex + 1} ` +
            `(${list[0].chapterFile}): ${values.map(formatValue).join(' → ')} ` +
            `(lines ${list.map((m) => m.line).join(', ')})`,
          values,
        });
      }
    }

    // Staleness: long gaps without a mention, including to the end.
    if (staleLimit > 0 && chapters.length > 0) {
      const mentionedChapters = [...new Set(own.map((m) => m.chapterIndex))].sort((a, b) => a - b);
      const gaps: { from: number; to: number }[] = [];
      for (let i = 1; i < mentionedChapters.length; i++) {
        gaps.push({ from: mentionedChapters[i - 1], to: mentionedChapters[i] });
      }
      gaps.push({ from: mentionedChapters[mentionedChapters.length - 1], to: chapters.length - 1 });
      for (const gap of gaps) {
        const silentChapters = gap.to - gap.from;
        if (silentChapters >= staleLimit) {
          const atEnd = gap.to === chapters.length - 1 && !mentionedChapters.includes(gap.to);
          issues.push({
            severity: 'info',
            rule: 'stale-field',
            field: field.name,
            chapterIndex: gap.to,
            chapterFile: chapters[gap.to]?.file ?? null,
            message:
              `${field.name} was not mentioned for ${silentChapters} chapters ` +
              (atEnd
                ? `(last seen chapter ${gap.from + 1}, still absent at chapter ${gap.to + 1})`
                : `(after chapter ${gap.from + 1}, next seen chapter ${gap.to + 1})`) +
              `; readers may have forgotten it — or it was dropped by accident`,
          });
        }
      }
    }
  }

  const severityRank: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort(
    (a, b) =>
      severityRank[a.severity] - severityRank[b.severity] ||
      (a.chapterIndex ?? Infinity) - (b.chapterIndex ?? Infinity),
  );
}

export function analyze(chapters: Chapter[], configInput: StoryConfig): AnalysisResult {
  const config = validateConfig(configInput);
  const mentions = extractMentions(chapters, config);
  const issues = checkMentions(chapters, config, mentions);
  const timeline: Record<string, Mention[]> = {};
  for (const field of config.fields) {
    timeline[field.name] = mentions.filter((m) => m.field === field.name);
  }
  return {
    chapters: chapters.map(({ index, file, title }) => ({ index, file, title })),
    fields: config.fields.map(({ name, type }) => ({ name, type })),
    mentions,
    timeline,
    issues,
    summary: {
      chapters: chapters.length,
      mentions: mentions.length,
      errors: issues.filter((i) => i.severity === 'error').length,
      warnings: issues.filter((i) => i.severity === 'warning').length,
      infos: issues.filter((i) => i.severity === 'info').length,
    },
  };
}
