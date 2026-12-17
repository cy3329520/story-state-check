import type { AnalysisResult } from './core.js';

export type ReportFormat = 'text' | 'json' | 'markdown';

function fmt(value: number): string {
  return Number.isInteger(value) ? value.toLocaleString('en-US') : String(value);
}

function summaryLine(result: AnalysisResult): string {
  const s = result.summary;
  return (
    `${s.chapters} chapters, ${s.mentions} mentions, ` +
    `${s.errors} errors, ${s.warnings} warnings, ${s.infos} infos`
  );
}

export function formatText(result: AnalysisResult): string {
  const lines: string[] = [];
  lines.push('story-state-check report');
  lines.push(summaryLine(result));
  lines.push('');

  if (result.issues.length === 0) {
    lines.push('No continuity issues found.');
  } else {
    lines.push('Issues:');
    for (const issue of result.issues) {
      lines.push(`  [${issue.severity.toUpperCase()}] (${issue.rule}) ${issue.message}`);
    }
  }
  lines.push('');
  lines.push('Timeline:');
  for (const field of result.fields) {
    const mentions = result.timeline[field.name] ?? [];
    lines.push(`  ${field.name} (${field.type}):`);
    if (mentions.length === 0) lines.push('    (never mentioned)');
    for (const m of mentions) {
      lines.push(
        `    ch${m.chapterIndex + 1} ${m.chapterFile}:${m.line}  ${fmt(m.value)}  ${m.excerpt}`,
      );
    }
  }
  return lines.join('\n') + '\n';
}

export function formatMarkdown(result: AnalysisResult): string {
  const lines: string[] = [];
  lines.push('# story-state-check report');
  lines.push('');
  lines.push(summaryLine(result));
  lines.push('');
  lines.push('## Issues');
  lines.push('');
  if (result.issues.length === 0) {
    lines.push('No continuity issues found.');
  } else {
    lines.push('| Severity | Rule | Field | Chapter | Detail |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const issue of result.issues) {
      const chapter = issue.chapterIndex === null ? '—' : String(issue.chapterIndex + 1);
      const detail = issue.message.replace(/\|/g, '\\|');
      lines.push(`| ${issue.severity} | ${issue.rule} | ${issue.field} | ${chapter} | ${detail} |`);
    }
  }
  lines.push('');
  lines.push('## Timeline');
  for (const field of result.fields) {
    const mentions = result.timeline[field.name] ?? [];
    lines.push('');
    lines.push(`### ${field.name} (${field.type})`);
    lines.push('');
    if (mentions.length === 0) {
      lines.push('_Never mentioned._');
      continue;
    }
    lines.push('| Chapter | File:line | Value | Excerpt |');
    lines.push('| --- | --- | ---: | --- |');
    for (const m of mentions) {
      const excerpt = m.excerpt.replace(/\|/g, '\\|');
      lines.push(`| ${m.chapterIndex + 1} | ${m.chapterFile}:${m.line} | ${fmt(m.value)} | ${excerpt} |`);
    }
  }
  return lines.join('\n') + '\n';
}

export function formatReport(result: AnalysisResult, format: ReportFormat): string {
  switch (format) {
    case 'json':
      return JSON.stringify(result, null, 2) + '\n';
    case 'markdown':
      return formatMarkdown(result);
    case 'text':
      return formatText(result);
    default:
      throw new Error(`unknown format: ${format as string}`);
  }
}
