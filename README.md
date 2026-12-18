# story-state-check

A continuity checker for long-form fiction. Declare the numbers your story
tracks — bank balance, body stat, level, item counts — and the tool scans
every chapter, builds a timeline of each value, and flags contradictions:
stats that go down, balances that jump without explanation, values that
disagree within a chapter, and fields that vanish for dozens of chapters.

Built for serialised web novels (optimised for CJK text: Chinese numerals,
万/亿 units, alias matching), useful for any long-form fiction with a
progression system. Zero runtime dependencies, Node ≥ 18.

[中文说明](README.zh-CN.md)

## Why

Thirty chapters into a serial, nobody remembers whether the hero's balance
was 950,000 or 9,000,000, or whether their constitution stat was 135 or
110. Readers do — and they will tell you in the comments. This tool keeps
the ledger so you don't have to.

## Quick start

```bash
npx story-state-check init            # writes an example story.json
# edit story.json: declare your fields
npx story-state-check ./chapters --config story.json
```

Chapters are the `.md` / `.txt` files in the directory, read in natural
filename order (`chapter-2` before `chapter-10`).

Exit codes: `0` clean, `1` issues found, `2` usage/config/IO error — so it
drops into CI or a pre-publish script. Add `--fail-on error` to gate CI on
hard contradictions only and let warnings (stale / never-mentioned fields)
report without failing the build.

## Example

The bundled example is a 3-chapter story with two planted contradictions:

```bash
$ story-state-check examples/chapters --config examples/story.json
story-state-check report
3 chapters, 12 mentions, 1 errors, 1 warnings, 0 infos

Issues:
  [ERROR] (monotonic-decrease) 体质 went down from 135 (chapter 2) to 110 in chapter 3 (chapter-03.md:13)
  [WARNING] (balance-jump) 余额 jumped from 950,000 (chapter 2) to 9,000,000 in chapter 3 (chapter-03.md:11) (change 8,050,000 > threshold 500,000); check the text explains where it came from / went
```

The full report also prints a per-field timeline with chapter, line, and
the source excerpt for every mention. `--format json` and
`--format markdown` are available for tooling and review docs.

## Config

```json
{
  "fields": [
    { "name": "余额", "aliases": ["存款", "账户余额"], "type": "balance", "jumpThreshold": 500000 },
    { "name": "体质", "type": "monotonic" },
    { "name": "等级", "aliases": ["级"], "type": "level" },
    { "name": "灵石", "type": "count" }
  ],
  "options": { "staleChapters": 10, "sameChapter": "directional" }
}
```

| Field option | Meaning |
| --- | --- |
| `name` | Canonical name shown in reports. Also matched in text. |
| `aliases` | Other words the text uses for the same field. |
| `type` | `monotonic` \| `balance` \| `level` \| `count` (see rules below). |
| `pattern` | Custom regex string with one capture group for the number. Overrides alias matching. |
| `jumpThreshold` | Absolute change above which a balance/count jump is reported. |
| `ignore` | Regex strings; matching lines are skipped for this field. |

Global options: `balanceJumpThreshold` (default jump threshold),
`staleChapters` (default 10, `0` disables), `sameChapter`
(`directional` \| `strict`), `ignorePatterns` (skip lines for all fields).

## Rules

| Rule | Severity | Fires when |
| --- | --- | --- |
| `monotonic-decrease` | error | A `monotonic` field (stat, progress) goes down. |
| `level-decrease` | error | A `level` field goes down. |
| `balance-jump` | warning | A `balance`/`count` field changes by more than its threshold between chapters. Not an assertion of error — a prompt to check the text explains it. |
| `same-chapter-inconsistent` | warning | Values disagree within one chapter (directional mode: decreases of monotonic/level, or A→B→A oscillation of balance/count; strict mode: any 2+ distinct values). |
| `stale-field` | info | A field is not mentioned for `staleChapters` chapters. |
| `never-mentioned` | warning | A declared field never appears — usually a config typo. |
| `count-negative` | error | A `count` field is negative. |

## Number formats understood

- Arabic: `1234`, `1,295,000`, `12.5`, with units `129.5万`, `2亿`, `1.2万亿`
- Chinese: `一百二十三`, `两万五千`, `十五`, `一百零五`, `一亿二千万`, `三点五`
- Colloquial: `两万五` (= 25000), `三百五` (= 350)
- Mixed: `1万5千`

Mentions are matched as `field + connectors + number`
(`余额：80万元`, `体质达到135`) or adjacent reverse (`11级`, `129万余额`).

## Library use

```ts
import { scanChapters, analyze, formatReport } from 'story-state-check';

const chapters = await scanChapters('./chapters');
const result = analyze(chapters, config);
console.log(formatReport(result, 'markdown'));
if (result.summary.errors > 0) process.exit(1);
```

Also exported: `parseNumber`, `parseChineseNumber`, `extractMentions`,
`checkMentions`, `validateConfig`, and the TypeScript types.

## Limitations (honest ones)

- Extraction is regex-based, not NLP. It finds numbers near your field
  names; it does not understand plot. A flashback ("回忆里体质只有80") will
  look like a decrease unless you exclude it with `ignore` (per field) or
  `ignorePatterns` (global), or write a tighter `pattern`.
- Numbers stated without the field name nearby ("他赚了十五万") are not
  attributed to any field. Use a custom `pattern` if your text has a
  consistent phrasing for that.
- `balance-jump` is a review prompt, not a verdict: a legitimate windfall
  will be flagged until you raise the threshold.
- Chapter order is filename order. Name files so they sort correctly.

## Roadmap

- Per-character fields (the same stat tracked for several characters)
- `expect` annotations in text (`<!-- state: 余额=950000 -->`) to pin values
- Watch mode for drafting
- More numeral systems / languages

## Contributing

Issues and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). If the
checker misses or misreads a phrasing from your novel, that example is the
most useful bug report you can file.

## License

MIT
