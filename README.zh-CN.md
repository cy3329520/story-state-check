# story-state-check

长篇小说数值连贯性检查工具。把你连载里要追踪的数字声明出来——余额、体质、等级、物品数量——工具扫描全部章节，为每个字段生成时间线，并报告前后矛盾：数值倒退、余额无说明跳变、同章内自相矛盾、某个字段几十章没再出现。

为网文连载而做：支持中文数字、万/亿单位、字段别名。零运行时依赖，Node ≥ 18。

[English README](README.md)

## 为什么需要它

连载到几十章，没人记得主角余额到底是 95 万还是 900 万、体质是 135 还是 110。读者记得，而且会在评论区指出来。这个工具替你记账。

## 快速开始

```bash
npx story-state-check init            # 生成示例 story.json
# 编辑 story.json：声明你的字段
npx story-state-check ./chapters --config story.json
```

章节 = 目录下的 `.md` / `.txt` 文件，按文件名自然排序读取（`chapter-2` 在 `chapter-10` 前面）。

退出码：`0` 无问题，`1` 发现矛盾，`2` 用法/配置/IO 错误。可以接进发布前脚本或 CI。

## 示例

仓库自带一个 3 章示例小说，故意埋了 2 处矛盾：

```bash
$ story-state-check examples/chapters --config examples/story.json
story-state-check report
3 chapters, 12 mentions, 1 errors, 1 warnings, 0 infos

Issues:
  [ERROR] (monotonic-decrease) 体质 went down from 135 (chapter 2) to 110 in chapter 3 (chapter-03.md:13)
  [WARNING] (balance-jump) 余额 jumped from 950,000 (chapter 2) to 9,000,000 in chapter 3 (chapter-03.md:11) (change 8,050,000 > threshold 500,000); check the text explains where it came from / went
```

完整报告还会输出每个字段的时间线（章节、行号、原文片段）。`--format json` 给脚本用，`--format markdown` 可以贴进复盘文档，`--out 文件` 把报告写到文件。

## 配置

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

| 字段选项 | 含义 |
| --- | --- |
| `name` | 报告里显示的名字，同时也是正文里匹配的词。 |
| `aliases` | 正文里对同一字段的其他叫法，如余额的别名「存款」。 |
| `type` | `monotonic`（只增不减）\| `balance`（余额）\| `level`（等级）\| `count`（物品数量）。 |
| `pattern` | 自定义正则字符串，含一个捕获组装数字。设置后替代别名匹配。 |
| `jumpThreshold` | balance/count 变化超过这个绝对值就报告跳变。 |
| `ignore` | 正则字符串数组，匹配的行对该字段跳过（比如回忆、梦境里的旧数值）。 |

全局选项：`balanceJumpThreshold`（默认跳变阈值）、`staleChapters`（默认 10 章未提及提醒，`0` 关闭）、`sameChapter`（`directional` 宽松 / `strict` 严格）、`ignorePatterns`（所有字段跳过的行）。

四种类型怎么选：

- **monotonic**：体质、力量、进度、已解锁关卡——只该涨，跌了就是错。
- **level**：等级、境界、阶位——同上，报告措辞不同。
- **balance**：余额、存款——涨跌都正常，但大幅跳变要能在正文里找到来历。
- **count**：灵石、丹药、道具数量——涨跌正常，大幅跳变提醒，负数报错。

## 检查规则

| 规则 | 级别 | 触发条件 |
| --- | --- | --- |
| `monotonic-decrease` | error | monotonic 字段数值倒退。 |
| `level-decrease` | error | level 字段倒退。 |
| `balance-jump` | warning | balance/count 跨章变化超过阈值。不是断言写错，是提醒你核对正文有没有交代来历。 |
| `same-chapter-inconsistent` | warning | 同一章内数值自相矛盾。宽松模式：monotonic/level 章内倒退，或 balance/count 出现 A→B→A 摆动；严格模式：章内出现 2 个以上不同值就报。 |
| `stale-field` | info | 字段连续 `staleChapters` 章没被提及。 |
| `never-mentioned` | warning | 声明的字段全文没找到——通常是名字/别名写错了。 |
| `count-negative` | error | count 字段为负数。 |

## 能识别的数字写法

- 阿拉伯数字：`1234`、`1,295,000`、`12.5`，带单位 `129.5万`、`2亿`、`1.2万亿`
- 中文数字：`一百二十三`、`两万五千`、`十五`、`一百零五`、`一亿二千万`、`三点五`
- 口语省略：`两万五`（=25000）、`三百五`（=350）
- 混合：`1万5千`

提及的匹配方式：`字段名 + 连接词 + 数字`（`余额：80万元`、`体质达到135`），或紧贴的倒装（`11级`、`129万余额`）。

## 作为库使用

```ts
import { scanChapters, analyze, formatReport } from 'story-state-check';

const chapters = await scanChapters('./chapters');
const result = analyze(chapters, config);
console.log(formatReport(result, 'markdown'));
if (result.summary.errors > 0) process.exit(1);
```

还导出了 `parseNumber`、`parseChineseNumber`、`extractMentions`、`checkMentions`、`validateConfig` 及全部 TypeScript 类型。

## 限制（说实话）

- 抽取是正则匹配，不是 NLP 理解。它只找字段名附近的数字，不懂剧情。回忆杀里「当年体质只有 80」会被看成倒退——用字段的 `ignore` 或全局 `ignorePatterns` 排除回忆/梦境段落，或写更精确的 `pattern`。
- 没带字段名的数字（「他赚了十五万」）不会归到任何字段。如果你的正文有固定句式，用自定义 `pattern` 抓。
- `balance-jump` 是复查提醒不是判决：正当的大额收入也会被报，调高阈值即可。
- 章节顺序 = 文件名顺序，文件名要能正确排序（建议补零：`chapter-001.md`）。

### 误报怎么处理

1. 先看报告里的时间线和原文片段，确认是不是真矛盾。
2. 回忆/假设/他人数值混入 → 给字段加 `ignore` 正则，或全局 `ignorePatterns`。
3. 句式特殊抓不到/抓错 → 用 `pattern` 自定义，例如灵石写成「45枚灵石」：
   `"pattern": "(\\d+)\\s*枚灵石"`。
4. 跳变提醒太吵 → 调高 `jumpThreshold`。

## 路线图

- 按角色追踪同一字段（主角/配角各一份体质）
- 正文内标注钉住数值（`<!-- state: 余额=950000 -->`）
- 写作时 watch 模式
- 更多语言的数字系统

## 参与

欢迎 issue 和 PR，见 [CONTRIBUTING.md](CONTRIBUTING.md)。如果工具漏抓或误读了你小说里的某种句式，把那句原文贴进 issue，就是最有用的 bug 报告。

## 许可证

MIT
