# Contributing

Thanks for helping make story-state-check better. The most valuable
contribution is a real sentence from a real novel that the checker misses
or misreads — please file it as an issue with the sentence, your config
field, and what you expected.

## Development

```bash
git clone https://github.com/cy3329520/story-state-check
cd story-state-check
npm install
npm test          # builds with tsc, then runs node:test suites
npm run example   # runs the CLI on examples/ (exit 1 is expected there)
```

- TypeScript, zero runtime dependencies — please keep it that way.
  Dev dependencies are only `typescript` and `@types/node`.
- Node ≥ 18.
- Every behaviour change needs a test in `test/`. Number-parsing changes
  need cases in `test/numbers.test.mjs`; rule changes in
  `test/core.test.mjs`; CLI changes in `test/cli.test.mjs`.
- Update `CHANGELOG.md` under an "Unreleased" heading.

## Pull requests

- One topic per PR; describe the phrasing or rule it addresses.
- If you add a rule, document it in both READMEs' rule tables.
- CI (Node 18/20/22) must pass.

## Reporting false positives

Include: the exact line, the field config, the report excerpt, and why it
is not a contradiction. That is usually enough to fix the matcher or to
document the right `ignore` / `pattern` workaround.
