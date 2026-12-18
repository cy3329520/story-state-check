import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'dist', 'cli.js');

function run(args, cwd = root) {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout, stderr });
    });
  });
}

test('--help exits 0 and documents exit codes', async () => {
  const { code, stdout } = await run(['--help']);
  assert.equal(code, 0);
  assert.match(stdout, /Exit codes/);
});

test('example novel: catches the two planted contradictions, exit 1', async () => {
  const { code, stdout } = await run([
    'examples/chapters',
    '--config',
    'examples/story.json',
    '--format',
    'json',
  ]);
  assert.equal(code, 1);
  const result = JSON.parse(stdout);
  assert.equal(result.summary.chapters, 3);
  const rules = result.issues.map((i) => i.rule).sort();
  assert.deepEqual(rules, ['balance-jump', 'monotonic-decrease']);
});

test('clean chapters exit 0', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ssc-'));
  await writeFile(join(dir, 'chapter-01.md'), '余额：80万，体质：120，等级：5，灵石：30。');
  await writeFile(join(dir, 'chapter-02.md'), '余额：85万，体质：130，等级：6，灵石：32。');
  const { code, stdout } = await run([dir, '--config', 'examples/story.json']);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /No continuity issues/);
});

test('markdown format contains timeline table', async () => {
  const { stdout } = await run([
    'examples/chapters',
    '--config',
    'examples/story.json',
    '--format',
    'markdown',
  ]);
  assert.match(stdout, /## Timeline/);
  assert.match(stdout, /\| Chapter \| File:line \| Value \|/);
});

test('missing config / bad dir exit 2', async () => {
  assert.equal((await run(['examples/chapters'])).code, 2);
  assert.equal(
    (await run(['no-such-dir', '--config', 'examples/story.json'])).code,
    2,
  );
  assert.equal((await run(['--bogus'])).code, 2);
});

test('init writes a config and refuses to overwrite', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ssc-init-'));
  const path = join(dir, 'story.json');
  const first = await run(['init', path]);
  assert.equal(first.code, 0);
  const config = JSON.parse(await readFile(path, 'utf8'));
  assert.ok(Array.isArray(config.fields) && config.fields.length > 0);
  assert.equal((await run(['init', path])).code, 2);
  assert.equal((await run(['init', path, '--force'])).code, 0);
});

test('--fail-on error: warning-only run exits 0, default exits 1', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ssc-failon-'));
  await writeFile(join(dir, 'chapter-01.md'), '余额：80万。');
  const config = join(dir, 'story.json');
  await writeFile(
    config,
    JSON.stringify({
      fields: [
        { name: '余额', aliases: [], type: 'balance' },
        { name: '灵石', aliases: [], type: 'count' },
      ],
    }),
  );
  // 灵石 is never mentioned -> warning only, no errors.
  assert.equal((await run([dir, '--config', config])).code, 1);
  const relaxed = await run([dir, '--config', config, '--fail-on', 'error']);
  assert.equal(relaxed.code, 0, relaxed.stdout);
  assert.equal(
    (await run([dir, '--config', config, '--fail-on', 'bogus'])).code,
    2,
  );
});
