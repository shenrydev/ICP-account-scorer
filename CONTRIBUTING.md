# Contributing to ICP Account Scorer

Thanks for wanting to help. Small, focused changes are the easiest to review.

## Before you start

- For a bug, open an issue with the steps to see it. For a new feature or a new kind of criterion, open an issue first so we can agree on the shape before you write code.
- For a security problem, do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Where things live

- The scoring rules are in `rules.js`. It has no DOM and no network code, and `test/rules.test.js` covers it.
- The text sent to a model, the request bodies and the check on every reply are in `ai.js`. It makes no request itself.
- `net.js` is the only file allowed to make a request, and only to the two fixed provider addresses. A test fails if any other file does.
- The backtest's counting, the suggested weights and the holdout check are in `backtest.js`, the missing data report and what would move an account up a tier are in `rules.js`, the change between two runs is in `compare.js`, and the profile file is written and read in `profile.js`. None of them has DOM or network code.
- The sample accounts, their outcomes and the example profile are in `sample.js`. They are made up.

## Rules for a change

- No dependencies. The project has none, and a test fails if one is added.
- Rules mode makes no request of any kind. That is a promise to the people who use it.
- No new address may be added to the content security policy or to `net.js` without an issue that agrees it first.
- An API key is never stored, logged, shown, put in a link or put in a download. Tests in `test/security.test.js` pin this. Do not loosen them.
- The page must keep working from a plain file with no build step.
- Every change in behavior comes with a test.
- Sample data is made up. Never commit real account data, and never commit a key.
- The backtest only counts. It never says a gap is significant, proven or caused by the profile, and a group under the stated floor is marked as too small to read.
- Suggested weights are a proposal worked out by one stated rule, with the arithmetic shown. They are never applied without a press of the button, never offered under the stated minimum, and always come with the warning about fitting weights to the accounts they are tested on. No model is involved.
- The holdout split is repeatable: no clock and no random source. It is refused when either part is under its stated floor, and it always comes with the list of what it does not show.
- "Move up a tier" uses the same arithmetic as the score, and tests check every listed set against a real rescore, with one criterion for each column and with several on one column. No model is involved.
- An earlier scored CSV is treated as hostile. It is never part of a link, a profile file, the scored CSV, the summary or a request, and an account that cannot be matched one to one is left out and counted, never guessed.
- A column is tracked by its position in the file, never by its name.
- Plain words in text people read. No em dashes. No statistics or benchmarks stated as fact.

## Run the tests

```bash
npm test
```

There is no install step. The tests make no network request and need no key.

## Send the change

1. Fork the repository and make a branch.
2. Make the change with its test.
3. Run the tests.
4. Open a pull request that says what changed and why.

By contributing, you agree that your work is released under the [MIT license](LICENSE).
