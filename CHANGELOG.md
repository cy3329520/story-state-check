# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Percentages now parse in percentage points, in every spelling a web
  novel uses: `百分之五十` = `50%` = 50, `百分之三点五` = 3.5,
  `千分之五` = 0.5, `三成` = 30, `一成五` = 15, `十成` = 100. The
  extractor pattern captures them too, and `已` joined the connector
  words (`成功率已有八成`). Previously all of these were `NaN` / not
  captured, so a tracked 成功率 silently went unrecorded.

- The `兆` unit (10^12) now parses everywhere `万`/`亿` do: `1.2兆`,
  `一兆二千亿`, `二点五兆`, colloquial `一兆五`, and in the extractor
  pattern (previously `NaN` / not captured).

### Fixed

- Chinese decimals with a trailing unit now parse: `二点五万` = 25000,
  `一点二亿` = 120000000 (previously `NaN`, and the extractor pattern
  dropped the unit, capturing just `2.5`).

### Added

- `--fail-on error|warning` CLI option (default `warning`, unchanged
  behaviour): `--fail-on error` lets CI gate on hard contradictions
  while warnings (stale / never-mentioned fields) only report.

## [0.1.0] - 2026-12-17

### Added

- CLI: `story-state-check <chapters-dir> --config story.json` with
  `text` / `json` / `markdown` reports, `--out`, and exit codes 0/1/2.
- `init` subcommand generating an example config (refuses to overwrite
  without `--force`).
- Field types `monotonic`, `balance`, `level`, `count` with aliases,
  custom regex `pattern`, per-field `jumpThreshold`, and `ignore` rules.
- Rules: monotonic/level decrease, balance jump, same-chapter
  inconsistency (directional/strict), stale-field reminder,
  never-mentioned warning, negative count.
- Number parsing: Arabic with commas/decimals and 万/亿 units, Chinese
  numerals （一百二十三、两万五千、一亿二千万）, colloquial forms （两万五、三百五）,
  and mixed forms (1万5千）.
- Library API: `scanChapters`, `analyze`, `extractMentions`,
  `checkMentions`, `validateConfig`, `formatReport`, `parseNumber`,
  `parseChineseNumber`, with TypeScript types. Zero runtime dependencies.
- Example 3-chapter story with two planted contradictions.
