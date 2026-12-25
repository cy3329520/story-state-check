import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, extractMentions, validateConfig } from '../dist/index.js';

function chapters(texts) {
  return texts.map((text, index) => ({
    index,
    file: `chapter-${String(index + 1).padStart(2, '0')}.md`,
    title: `chapter ${index + 1}`,
    text,
  }));
}

const CONFIG = {
  fields: [
    { name: '余额', aliases: ['存款'], type: 'balance', jumpThreshold: 500000 },
    { name: '体质', type: 'monotonic' },
    { name: '等级', aliases: ['级'], type: 'level' },
    { name: '灵石', type: 'count' },
  ],
};

test('extracts mentions with value, chapter, line, excerpt', () => {
  const mentions = extractMentions(
    chapters(['# 第一章\n余额：129.5万，体质达到240。\n他升到了11级。']),
    validateConfig(CONFIG),
  );
  const byField = Object.fromEntries(mentions.map((m) => [m.field, m]));
  assert.equal(byField['余额'].value, 1295000);
  assert.equal(byField['余额'].line, 2);
  assert.equal(byField['体质'].value, 240);
  assert.equal(byField['等级'].value, 11);
  assert.match(byField['余额'].excerpt, /余额/);
});

test('extracts chinese numerals and aliases', () => {
  const mentions = extractMentions(
    chapters(['存款两万五千，体质一百二十三。']),
    validateConfig(CONFIG),
  );
  assert.equal(mentions.find((m) => m.field === '余额').value, 25000);
  assert.equal(mentions.find((m) => m.field === '体质').value, 123);
});

test('monotonic decrease is an error', () => {
  const result = analyze(chapters(['体质：240', '体质：235']), CONFIG);
  const issue = result.issues.find((i) => i.rule === 'monotonic-decrease');
  assert.ok(issue);
  assert.equal(issue.severity, 'error');
  assert.deepEqual(issue.values, [240, 235]);
});

test('level decrease is an error, level increase is fine', () => {
  const down = analyze(chapters(['等级：11', '等级：10']), CONFIG);
  assert.ok(down.issues.some((i) => i.rule === 'level-decrease' && i.severity === 'error'));
  const up = analyze(chapters(['等级：11', '等级：12']), CONFIG);
  assert.ok(!up.issues.some((i) => i.rule === 'level-decrease'));
});

test('balance jump above threshold is a warning, below is silent', () => {
  const jump = analyze(chapters(['余额：80万', '余额：900万']), CONFIG);
  const issue = jump.issues.find((i) => i.rule === 'balance-jump');
  assert.ok(issue);
  assert.equal(issue.severity, 'warning');
  const ok = analyze(chapters(['余额：80万', '余额：95万']), CONFIG);
  assert.ok(!ok.issues.some((i) => i.rule === 'balance-jump'));
});

test('same-chapter inconsistency: directional vs strict', () => {
  const texts = ['体质：240。\n后来体质：235。'];
  const directional = analyze(chapters(texts), CONFIG);
  assert.ok(directional.issues.some((i) => i.rule === 'same-chapter-inconsistent'));

  const progression = ['体质：240。\n突破后体质：260。'];
  const relaxed = analyze(chapters(progression), CONFIG);
  assert.ok(!relaxed.issues.some((i) => i.rule === 'same-chapter-inconsistent'));
  const strict = analyze(chapters(progression), {
    ...CONFIG,
    options: { sameChapter: 'strict' },
  });
  assert.ok(strict.issues.some((i) => i.rule === 'same-chapter-inconsistent'));
});

test('balance oscillation A→B→A within a chapter is flagged', () => {
  const result = analyze(
    chapters(['余额：80万。\n买了装备，余额：70万。\n余额：80万。']),
    CONFIG,
  );
  assert.ok(result.issues.some((i) => i.rule === 'same-chapter-inconsistent'));
});

test('stale field reminder after configured gap', () => {
  const texts = ['灵石：30', ...Array.from({ length: 11 }, () => '雾更浓了。'), '灵石：31'];
  const result = analyze(chapters(texts), { ...CONFIG, options: { staleChapters: 10 } });
  const issue = result.issues.find((i) => i.rule === 'stale-field' && i.field === '灵石');
  assert.ok(issue);
  assert.equal(issue.severity, 'info');
});

test('never-mentioned field warns (likely a config typo)', () => {
  const result = analyze(chapters(['体质：120']), CONFIG);
  assert.ok(result.issues.some((i) => i.rule === 'never-mentioned' && i.field === '灵石'));
});

test('custom pattern and ignore rules', () => {
  const config = {
    fields: [
      { name: '灵石', type: 'count', pattern: '(\\d+)\\s*枚灵石' },
      { name: '体质', type: 'monotonic', ignore: ['回忆'] },
    ],
  };
  const mentions = extractMentions(
    chapters(['他有45枚灵石。\n回忆里体质：80。\n现在体质：120。']),
    validateConfig(config),
  );
  assert.equal(mentions.find((m) => m.field === '灵石').value, 45);
  const body = mentions.filter((m) => m.field === '体质');
  assert.equal(body.length, 1);
  assert.equal(body[0].value, 120);
});

test('config validation rejects bad input', () => {
  assert.throws(() => validateConfig({ fields: [] }), /non-empty/);
  assert.throws(
    () => validateConfig({ fields: [{ name: 'x', type: 'nope' }] }),
    /type must be one of/,
  );
  assert.throws(
    () => validateConfig({ fields: [{ name: 'x', type: 'count', pattern: '(' }] }),
    /invalid pattern/,
  );
});

test('timeline groups mentions per field in order', () => {
  const result = analyze(chapters(['体质：120', '体质：135', '体质：150']), CONFIG);
  assert.deepEqual(result.timeline['体质'].map((m) => m.value), [120, 135, 150]);
  assert.equal(result.summary.chapters, 3);
});

test('extracts percentage mentions in every spelling as percentage points', () => {
  const config = validateConfig({ fields: [{ name: '成功率', type: 'count' }] });
  const mentions = extractMentions(
    chapters(['成功率百分之五十。', '成功率提升到65%。', '成功率已有八成。']),
    config,
  );
  assert.deepEqual(mentions.map((m) => m.value), [50, 65, 80]);
});
