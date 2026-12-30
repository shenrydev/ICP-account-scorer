# ICP Account Scorer

[![Tests](https://github.com/shenrydev/ICP-account-scorer/actions/workflows/test.yml/badge.svg)](https://github.com/shenrydev/ICP-account-scorer/actions/workflows/test.yml)

Load a CSV of accounts, describe your ideal customer profile, and get every account scored 0 to 100 with a tier and the reasons.

It has two modes. Rules mode is the default: it runs entirely in your browser, needs no key and makes no network request. AI reasons is optional: with your own model API key, it asks a model for a second opinion on the accounts you pick.

No signup, no tracking, nothing stored.

**[Try the live demo](https://shenrydev.github.io/ICP-account-scorer/)**

## Screenshot

[![The built-in example: 60 made-up accounts scored against a profile of seven criteria, 9 of 60 in tier A, a bar chart and a table of the four tiers, the data coverage table, and the backtest with the win rate for each tier and each criterion](screenshot.png)](https://shenrydev.github.io/ICP-account-scorer/)

The built-in example, 60 made-up companies, at 1280 pixels wide.

## What it does

- **Loads a CSV:** pick a file or paste the text. It is read in your browser. Commas, semicolons, tabs and bars are detected as the separator.
- **A profile made of criteria:** each criterion checks one column. A number is in a range, a cell is one of a list, a cell contains or does not contain some text, or a cell is not blank.
- **Weights:** each criterion has a weight from 0 to 100. The score is the weighted share of criteria met.
- **Must have:** a criterion can be marked as a must-have. An account that fails one is Not a fit, or has its score capped. You choose which.
- **Disqualify if true:** a criterion can rule an account out. It scores 0 and is Not a fit.
- **Tiers:** A, B, C and Not a fit, with cut-offs you can edit.
- **Column guessing:** a new criterion starts on a column you have not used, with a check that suits what the column holds.
- **Missing data, stated:** each account lists its missing fields, and a coverage table counts them for each column. You choose whether a missing value counts as not met or is left out of that account's math.
- **The reasons, for every account:** press "Why" under an account for each criterion, the value it saw and whether it was met.
- **A sortable table, tier counts and a chart:** the chart has the same numbers in a table under it.
- **Backtest, optional:** if your file has a column that says which accounts you won and lost, pick it and choose which values count as won and which as lost. The page shows the win rate and the count for each tier, says whether tier A won more often than B, C and Not a fit, and for each criterion sets the win rate when it was met against when it was not. Blanks and other values are left out and counted. A group with fewer than 5 accounts that have an outcome is marked as too small to read.
- **AI reasons, optional:** for the accounts you select, a model returns a fit score, a two sentence reason and one opening angle. The AI score sits next to the rules score and never replaces it.
- **Download scored CSV:** your original columns plus the score, the tier and the reasons. With a backtest on, one more column says whether each account counted as won, lost or left out.
- **Copy summary as Markdown, and print.** Both include the backtest when it is on.
- **Copy link to this ICP:** a link that opens the page with the same profile. It holds the profile only: no account data and no key.
- **Save and load a profile as a file:** "Save profile as a file" downloads the profile as a small JSON file, and "Load a profile file" reads one back. The file holds the profile only: never accounts, never a key. A file that is not exactly the shape this tool writes is refused whole, with a message.
- **Load an example and Clear everything.**
- **Keyboard and screen reader friendly:** every control has a label, and the page works at 360 pixels wide.

## Use it

Open the [live demo](https://shenrydev.github.io/ICP-account-scorer/), or download this repository and open `index.html`. There is nothing to install and nothing to build.

1. Load your accounts, or press "Load an example".
2. Add a criterion for each thing that makes an account a good fit, and give it a weight.
3. Read the results. Change a criterion and every score updates as you type.
4. Optional: if the file says which accounts you won and lost, pick that column under the account name column to backtest the tiers.
5. Optional: save the profile as a file, so you can load it next time or hand it to a colleague.
6. Optional: open "AI reasons", choose a provider, paste a key, preview the first request and send.

## How the score is worked out

- Each criterion checks one column of one account and comes out as met, not met or missing.
- **Score** = 100 x (the weights of the criteria met) / (the weights of the criteria counted), rounded to a whole number.
- **Missing values.** A blank cell, or text where a number is needed, is missing. Either the criterion counts as not met, or it is left out of that account's math, so it is in neither the top nor the bottom of the fraction.
- **Must have.** A must-have counts toward the score like any other criterion. If it is not met, the account is Not a fit and its score is held just under the C cut-off, or its score is capped at a number you set and the tier follows the score.
- **Disqualify if true.** Not part of the score. An account that clearly matches one scores 0 and is Not a fit. A blank cell never disqualifies.
- **Tier.** A, B or C by the cut-offs. Below the C cut-off is Not a fit. An account with nothing to check shows "No score", not 0.
- **Numbers.** "1,200", "$4.5M", "250k" and "40%" are read as numbers. Text compares without regard to capitals or extra spaces.

The default cut-offs are A from 80, B from 60 and C from 40. They are examples, not a standard. Change them to suit your own list.

## The backtest

A score is only your own rules applied to your own list. If the list also says what happened, the backtest sets the two side by side.

- Pick the column that says won or lost. A column called "outcome", "deal outcome", "won or lost" or "result" is picked for you, and "None" turns the backtest off.
- Each value in that column gets a choice: counts as won, counts as lost, or leave out. Common words such as "Won", "Closed Won", "Lost" and "Closed Lost" are guessed, and you can change any of them. The 20 most common values are listed. Rarer ones are left out.
- **Win rate** = won / (won + lost). An account with a blank cell, or a value you left out, is in neither number, and the page says how many there were.
- **By tier:** the count and the win rate for A, B, C and Not a fit, and one line that says whether tier A won more often than each of the others.
- **By criterion:** the win rate of the accounts that met it against the accounts that did not, and the gap in points. An account with no value for a criterion is in neither group, and is counted.
- **Small groups:** a group with fewer than 5 accounts that have an outcome is marked as too small to read, with its count, and is not compared. Five is a plain floor, not a test of anything. A larger group can still move a lot with one or two accounts.
- It counts what happened in one file. It does not say a gap is real, and it does not say the profile caused it. If a criterion checks the outcome column itself, the page says that its line means nothing.

## The example

"Load an example" loads 60 made-up companies, each with an invented outcome, and this profile:

| Criterion | Role | Weight |
|---|---|---|
| industry is one of: Software, Fintech | Must have | 3 |
| employees is between 50 and 500 | Score | 3 |
| country is one of: United States, Canada, United Kingdom | Score | 2 |
| tech used contains any of: Salesforce, HubSpot | Score | 2 |
| last funding year is at least 2022 | Score | 1 |
| annual revenue band is not blank | Score | 1 |
| tech used contains any of: Spreadsheets only | Disqualify | none |

With a missing value counted as not met, and a failed must-have set to Not a fit:

| Tier | Accounts | Share |
|---|---|---|
| A | 9 | 15% |
| B | 9 | 15% |
| C | 9 | 15% |
| Not a fit | 33 | 55% |

The best account is Yarrowgate Software at 100. Of the 33 that are Not a fit, 30 failed the must-have, 4 were disqualified (2 of them did both), and 1 scored below the C cut-off. The file has 25 blank cells and one employee count written as "about 200", and the coverage table shows where: employees is missing for 7 of 60 accounts, last funding year for 5, and country, tech used and annual revenue band for 3 each.

The example's outcome column holds "Won" for 16 accounts, "Lost" for 31, "Open" for 8, and is blank for 5. With "Won" counted as won, "Lost" as lost and "Open" left out, 47 of 60 accounts have an outcome and 34% of them were won:

| Tier | Accounts | With an outcome | Won | Lost | Win rate |
|---|---|---|---|---|---|
| A | 9 | 8 | 6 | 2 | 75% |
| B | 9 | 7 | 4 | 3 | 57% |
| C | 9 | 7 | 2 | 5 | 29% |
| Not a fit | 33 | 25 | 4 | 21 | 16% |

| Criterion | Won when met | Won when not met | Gap |
|---|---|---|---|
| industry is one of: Software, Fintech | 12 of 25 (48%) | 4 of 22 (18%) | 30 points higher when met |
| employees is between 50 and 500 | 14 of 35 (40%) | 1 of 8 (13%) | 27 points higher when met |
| country is one of: United States, Canada, United Kingdom | 12 of 28 (43%) | 3 of 16 (19%) | 24 points higher when met |
| tech used contains any of: Salesforce, HubSpot | 12 of 26 (46%) | 4 of 20 (20%) | 26 points higher when met |
| last funding year is at least 2022 | 4 of 14 (29%) | 11 of 30 (37%) | 8 points lower when met |
| annual revenue band is not blank | 16 of 44 (36%) | 0 of 3 (0%) | Not compared: 3 accounts is too small to read |
| tech used contains any of: Spreadsheets only (disqualifier) | 1 of 3 (33%) | 15 of 43 (35%) | Not compared: 3 accounts is too small to read |

Every company in the example is invented, and so is every outcome. The outcomes were written to give the backtest something to show, including one criterion with a lower win rate when met and two groups too small to read. They are not evidence that this profile, or any profile, works.

## AI reasons

This mode is off until you use it. Nothing is sent unless you paste a key, press "Preview what will be sent", and then press Send.

- **Providers:** Anthropic (the Messages API) and OpenAI (the Chat Completions API). You pick the provider and type or pick a model id. The model field starts on an example for each provider, a mid-tier model for Anthropic, with others offered as suggestions. Model names change, so type the one your key can use.
- **What is sent:** for each account you selected, the columns you ticked, plus your profile text. Nothing else. The outcome column is not ticked unless you tick it, and the backtest is never sent. The page shows how many requests will be made and the exact body of the first one before anything is sent.
- **Where it goes:** straight from your browser to the provider you picked. There is no server of ours in between, so we never see your accounts or your key.
- **How many:** one request for each account, at most 50 in a run, three at a time, each with a one minute limit. A Stop button ends the run.
- **What comes back:** a fit score from 0 to 100, a reason and an opening angle, as JSON. A reply in any other shape is not used.
- **Advisory only:** a model can be wrong, and text inside your CSV could try to steer it. The account is sent marked as data, and the model is told to treat it as data, but that is not a guarantee. The AI score is shown next to the rules score, never in place of it.
- **Cost:** you pay your provider for each request. This tool does not know or show what a run costs.

### About your key

- The key is typed into a password field and held only in the page's memory. It is never saved, never put in a link, a download or the summary, and it is gone when you reload or press "Forget key".
- **Create a restricted key just for this, with a low spending limit and only the access it needs, and revoke it when you are done.** A key pasted into any web page is exposed to that page and to your browser extensions.
- Some organizations block requests sent straight from a browser. If yours does, the provider refuses the request and the page says so.
- The provider handles what you send under its own terms and its own data retention settings. Check them before you send account data.

## Privacy

- Rules mode sends nothing anywhere. There is no server, no login, no cookies, no storage and no analytics.
- The browser's content security policy lets the page connect to exactly two hosts, `api.anthropic.com` and `api.openai.com`, and only AI mode does. Every other address is refused by the browser itself.
- The address bar does not change while you type. A link is only built when you press "Copy link to this ICP", and it holds the profile alone.
- The profile in a link sits after the `#`, the part of an address a browser never sends to a server. When someone opens the link, the page reads the profile and removes it from the address.

Details and how to check it yourself are in [SECURITY.md](SECURITY.md).

## Limits

- The score only knows what is in your file. A wrong or stale cell gives a wrong score.
- It is not a prediction. The score is the share of your own criteria an account met, and it is only as good as the criteria and the data.
- The backtest counts what happened in one file. It makes no claim that a gap is real or that the profile caused it. Accounts you already chose to work may have been won for reasons the file does not hold.
- The backtest lists the 20 most common values of the outcome column. An account with a rarer value is left out and counted.
- A profile file over 512 KB is refused. The largest profile this tool can save is smaller than that.
- The weights and cut-offs are yours. The defaults are examples, not a standard, and there is no data about other companies in the tool.
- "Is one of" needs the whole cell to match. Use "contains any of" for cells that hold a list.
- A file over 5 MB, or with more than 60 columns, is refused with a message. A file with more than 10,000 accounts is cut at 10,000, and the page says so.
- A profile holds at most 20 criteria, and a criterion at most 40 values.
- AI mode sends at most 50 accounts in one run, and a cell longer than 500 characters is cut before it is sent.
- A model can be wrong, can be steered by text in a cell, and may answer differently each time.
- A browser or a password manager may still offer to save the key field, even though the page asks it not to.
- Nothing is saved by the page. Reload it and the accounts, the profile, the results and the key are gone, unless you copied a link, saved the profile as a file or downloaded the scored CSV.

## Security

Rules mode cannot send your data anywhere, and the browser enforces that. AI mode can reach two fixed hosts and nothing else, and only after you preview and confirm. Details, the list of attacks it defends against and how to verify it are in [SECURITY.md](SECURITY.md).

## Run the tests

Needs Node 20 or newer. No install step.

```bash
node --test
```

There are 719 tests. They run on Linux and Windows on every push. No test calls a real provider or uses a real key.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `rules.js` | The criteria, the score, the tiers and the data coverage. No DOM |
| `csv.js` | Reads and writes CSV text, with size caps, and makes formula cells safe |
| `sample.js`, `sample-accounts.csv` | The 60 made-up companies, their invented outcomes and the example profile |
| `share.js` | Packs the profile into a link and reads it back, refusing anything malformed |
| `profile.js` | Writes the profile as the text of a JSON file and reads one back, refusing anything malformed |
| `backtest.js` | Counts the win rate for each tier and each criterion against an outcome column. No DOM |
| `report.js` | Builds the Markdown summary and the rows of the scored CSV, and escapes every value |
| `ai.js` | Builds the prompt and the request for each provider, and checks every reply. Makes no request |
| `net.js` | The only file that makes a request. Two fixed addresses, a concurrency cap, a time limit and Stop |
| `chart.js` | Draws the tier counts as plain SVG bars |
| `app.js` | Connects the page to all of the above |
| `guard.js` | Keeps the page hidden if another site tries to embed it |
| `style.css` | Styles, light and dark, and the print layout |
| `test/rules.test.js` | Tests for the scoring rules |
| `test/csv.test.js` | Tests for the CSV reader and writer |
| `test/sample.test.js` | Tests that the example gives the figures in this file |
| `test/share.test.js` | Tests for the link, with hostile input |
| `test/profile.test.js` | Tests for the profile file, with hostile input |
| `test/backtest.test.js` | Tests for the backtest: the counts, what is left out and the small-group warnings |
| `test/report.test.js` | Tests for the Markdown summary and the download's rows |
| `test/ai.test.js` | Tests for the prompt, the request for both providers, and replies that are hostile or malformed |
| `test/net.test.js` | Tests for the sender, with a stand-in for the browser's request function |
| `test/page.test.js` | A run of the page's own scripts against a stand-in page, with hostile links, cells and model replies |
| `test/security.test.js` | Tests that the security promises still hold |

## More free GTM tools

This is one of a series of open source GTM tools. Each one is free, has no signup, and keeps your data on your machine.

| Tool | What it does | Code |
|---|---|---|
| [Speed-to-Lead Calculator](https://seankhenry.com/tools/speed-to-lead-calculator) | How fast your team answers new leads, and what the delay costs. Runs in the browser. | [Source](https://github.com/shenrydev/speed-to-lead-calculator) |
| [CRM Dedupe Auditor](https://seankhenry.com/tools/crm-dedupe-auditor) | Finds likely duplicate records in a CRM export and says why each pair matched. Runs in the browser. | [Source](https://github.com/shenrydev/crm-dedupe-auditor) |
| [Rev Share and Payout Calculator](https://seankhenry.com/tools/rev-share-payout-calculator) | Partner payouts, tiers, holds and statements from one file. Runs in the browser. | [Source](https://github.com/shenrydev/rev-share-payout-calculator) |
| [Dedupe CLI](https://seankhenry.com/tools/dedupe-cli) | Finds duplicate records in a CRM export from the command line, and writes a cleaned copy. | [Source](https://github.com/shenrydev/Dedupe-CLI) |
| [GTM Agent Skills](https://seankhenry.com/tools/gtm-agent-skills) | Twelve skills that teach a coding agent common RevOps jobs. | [Source](https://github.com/shenrydev/gtm-agent-skills) |
| [GTM MCP Server](https://seankhenry.com/tools/gtm-mcp-server) | A read-only local MCP server with thirteen tools for CRM exports. | [Source](https://github.com/shenrydev/GTMMCPserver) |
| [RevOps Plugin for Claude Code](https://seankhenry.com/tools/revops-plugin) | The skills, an analyst agent and the server in one install. | [Source](https://github.com/shenrydev/RevOpspluginforClaudeCode) |
| [Awesome GTM Engineering](https://seankhenry.com/tools/awesome-gtm-engineering) | A curated list of open source GTM tools, with the license on every entry. | [Source](https://github.com/shenrydev/awesome-gtm-engineering) |
| [Agent Guardrail Starter](https://seankhenry.com/tools/agent-guardrail-starter) | A plan, limits, approval, a receipt and an undo between an automated agent and changes to your CRM records. | [Source](https://github.com/shenrydev/agent-guardrail-starter) |
| [GTM Systems Scorecard](https://seankhenry.com/tools/gtm-systems-scorecard) | Grades your go-to-market systems across six areas and ranks your own gaps. Runs in the browser. | [Source](https://github.com/shenrydev/GTM-Systems-Scorecard) |
| [Reverse Funnel Calculator](https://seankhenry.com/tools/reverse-funnel-calculator) | Works back from a revenue target to the deals, meetings and leads it takes, and the date each must exist by. Runs in the browser. | [Source](https://github.com/shenrydev/reverse-funnel-calculator) |
| [Pipeline Coverage Calculator](https://seankhenry.com/tools/pipeline-coverage-calculator) | Whether you have enough pipeline to hit the number, and how much more you need if you do not. Runs in the browser. | [Source](https://github.com/shenrydev/pipeline-coverage-calculator) |

## Contributing

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). New kinds of criteria and clearer wording are welcome.

## License

[MIT](LICENSE). Built by [Sean Henry](https://seankhenry.com).
