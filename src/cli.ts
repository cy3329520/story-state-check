#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { analyze, validateConfig } from './core.js';
import type { StoryConfig } from './core.js';
import { scanChapters } from './scan.js';
import { formatReport } from './report.js';
import type { ReportFormat } from './report.js';

const VERSION = '0.1.0';

const HELP = `story-state-check ${VERSION}
Check numeric/state continuity across chapters of a long-form novel.

Usage:
  story-state-check <chapters-dir> --config story.json [options]
  story-state-check init [path] [--force]

Options:
  --config <path>     JSON config declaring fields to track (required)
  --format <format>   text (default) | json | markdown
  --out <path>        Write the report to a file instead of stdout
  --fail-on <level>   error | warning (default warning): lowest severity
                      that makes the exit code 1
  --help              Show this help
  --version           Show version

Exit codes:
  0  no errors or warnings
  1  continuity issues at or above the --fail-on level
  2  usage, config, or IO error

Example:
  story-state-check ./chapters --config story.json --format markdown
`;

const EXAMPLE_CONFIG = {
  fields: [
    { name: '余额', aliases: ['存款', '账户余额'], type: 'balance', jumpThreshold: 500000 },
    { name: '体质', aliases: [], type: 'monotonic' },
    { name: '等级', aliases: ['级'], type: 'level' },
    { name: '灵石', aliases: [], type: 'count' },
  ],
  options: { staleChapters: 10, sameChapter: 'directional' },
};

interface CliOptions {
  dir?: string;
  config?: string;
  format: ReportFormat;
  out?: string;
  force: boolean;
  failOn: 'error' | 'warning';
}

function parseArgs(argv: string[]): { command: 'check' | 'init' | 'help' | 'version'; options: CliOptions } {
  const options: CliOptions = { format: 'text', force: false, failOn: 'warning' };
  const positional: string[] = [];
  let command: 'check' | 'init' | 'help' | 'version' = 'check';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = (): string => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`missing value for ${arg}`);
      return value;
    };
    switch (arg) {
      case '--help':
      case '-h':
        command = 'help';
        break;
      case '--version':
      case '-v':
        command = 'version';
        break;
      case '--config':
        options.config = next();
        break;
      case '--format': {
        const value = next();
        if (value !== 'text' && value !== 'json' && value !== 'markdown') {
          throw new Error(`--format must be text | json | markdown (got ${value})`);
        }
        options.format = value;
        break;
      }
      case '--out':
        options.out = next();
        break;
      case '--fail-on': {
        const value = next();
        if (value !== 'error' && value !== 'warning') {
          throw new Error(`--fail-on must be error | warning (got ${value})`);
        }
        options.failOn = value;
        break;
      }
      case '--force':
        options.force = true;
        break;
      default:
        if (arg.startsWith('-')) throw new Error(`unknown option: ${arg}`);
        positional.push(arg);
    }
  }

  if (command === 'check' && positional[0] === 'init') {
    command = 'init';
    positional.shift();
  }
  options.dir = positional[0];
  if (positional.length > 1) throw new Error(`unexpected extra argument: ${positional[1]}`);
  return { command, options };
}

async function runInit(options: CliOptions): Promise<number> {
  const path = options.dir ?? 'story.json';
  const content = JSON.stringify(EXAMPLE_CONFIG, null, 2) + '\n';
  try {
    await writeFile(path, content, { encoding: 'utf8', flag: options.force ? 'w' : 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      console.error(`error: ${path} already exists (use --force to overwrite)`);
      return 2;
    }
    throw err;
  }
  console.log(`wrote example config to ${path} — edit the fields to match your story`);
  return 0;
}

async function runCheck(options: CliOptions): Promise<number> {
  if (!options.dir) {
    console.error('error: missing <chapters-dir>\n');
    console.error(HELP);
    return 2;
  }
  if (!options.config) {
    console.error('error: missing --config <path> (run "story-state-check init" to create one)');
    return 2;
  }

  let config: StoryConfig;
  try {
    const raw = await readFile(options.config, 'utf8');
    config = validateConfig(JSON.parse(raw));
  } catch (err) {
    console.error(`error: cannot load config ${options.config}: ${(err as Error).message}`);
    return 2;
  }

  let chapters;
  try {
    chapters = await scanChapters(options.dir);
  } catch (err) {
    console.error(`error: ${(err as Error).message}`);
    return 2;
  }

  const result = analyze(chapters, config);
  const report = formatReport(result, options.format);
  if (options.out) {
    await writeFile(options.out, report, 'utf8');
    console.error(`report written to ${options.out}`);
  } else {
    process.stdout.write(report);
  }
  const failing =
    options.failOn === 'error'
      ? result.summary.errors
      : result.summary.errors + result.summary.warnings;
  return failing > 0 ? 1 : 0;
}

async function main(): Promise<void> {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`error: ${(err as Error).message}\n`);
    console.error(HELP);
    process.exitCode = 2;
    return;
  }

  try {
    switch (parsed.command) {
      case 'help':
        console.log(HELP);
        process.exitCode = 0;
        break;
      case 'version':
        console.log(VERSION);
        process.exitCode = 0;
        break;
      case 'init':
        process.exitCode = await runInit(parsed.options);
        break;
      case 'check':
        process.exitCode = await runCheck(parsed.options);
        break;
    }
  } catch (err) {
    console.error(`error: ${(err as Error).message}`);
    process.exitCode = 2;
  }
}

void main();
