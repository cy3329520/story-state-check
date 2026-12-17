export { parseNumber, parseChineseNumber, NUMBER_PATTERN } from './numbers.js';
export {
  analyze,
  checkMentions,
  extractMentions,
  validateConfig,
} from './core.js';
export type {
  AnalysisResult,
  Chapter,
  CheckOptions,
  FieldConfig,
  FieldType,
  Issue,
  Mention,
  Severity,
  StoryConfig,
} from './core.js';
export { scanChapters, compareChapterNames } from './scan.js';
export { formatReport, formatText, formatMarkdown } from './report.js';
export type { ReportFormat } from './report.js';
