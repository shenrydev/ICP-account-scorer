# ICP Account Scorer

[![Tests](https://github.com/shenrydev/ICP-account-scorer/actions/workflows/test.yml/badge.svg)](https://github.com/shenrydev/ICP-account-scorer/actions/workflows/test.yml)

Load a CSV of accounts, describe your ideal customer profile, and get every account scored 0 to 100 with a tier and the reasons.

It has two modes. Rules mode is the default: it runs entirely in your browser, needs no key and makes no network request. AI reasons is optional: with your own model API key, it asks a model for a second opinion on the accounts you pick.

No signup, no tracking, nothing stored.

**[Try the live demo](https://shenrydev.github.io/ICP-account-scorer/)**

## Screenshot

[![The built-in example: 60 made-up accounts scored against a profile of seven criteria, 9 of 60 in tier A, a bar chart and a table of the four tiers, the data coverage table, and the accounts table with the best account first](screenshot.png)](https://shenrydev.github.io/ICP-account-scorer/)

The built-in example, 60 made-up companies, at 1280 pixels wide.

## What it does

- **Loads a CSV:** pick a file or paste the text. It is read in your browser. Commas, semicolons, tabs and bars are detected as the separator.
- **A profile made of criteria:** each criterion checks one column. A number is in a range, a cell is one of a list, a cell contains or does not contain some text, or a cell is not blank.
- **Weights:** each criterion has a weight from 1 to 100. The score is the weighted share of criteria met.
- **Must have:** a criterion can be marked as a must-have. An account that fails one is Not a fit, or has its score capped. You choose which.
- **Disqualify if true:** a criterion can rule an account out. It scores 0 and is Not a fit.
- **Tiers:** A, B, C and Not a fit, with cut-offs you can edit.
- **Column guessing:** a new criterion starts on a column you have not used, with a check that suits what the column holds.
- **Missing data, stated:** each account lists its missing fields, and a coverage table counts them for each column. You choose whether a missing value counts as not met or is left out of that account's math.
- **The reasons, for every account:** press "Why" under an account for each criterion, the value it saw and whether it was met.
- **A sortable table, tier counts and a chart:** the chart has the same numbers in a table under it.
- **AI reasons, optional:** for the accounts you select, a model returns a fit score, a two sentence reason and one opening angle. The AI score sits next to the rules score and never replaces it.
- **Download scored CSV:** your original columns plus the score, the tier and the reasons.
- **Copy summary as Markdown, and print.**
- **Copy link to this ICP:** a link that opens the page with the same profile. It holds the profile only: no account data and no key.
- **Load an example and Clear everything.**
- **Keyboard and screen reader friendly:** every control has a label, and the page works at 360 pixels wide.

## Use it

Open the [live demo](https://shenrydev.github.io/ICP-account-scorer/), or download this repository and open `index.html`. There is nothing to install and nothing to build.

1. Load your accounts, or press "Load an example".
2. Add a criterion for each thing that makes an account a good fit, and give it a weight.
3. Read the results. Change a criterion and every score updates as you type.
4. Optional: open "AI reasons", choose a provider, paste a key, preview the first request and send.

## How the score is worked out

- Each criterion checks one column of one account and comes out as met, not met or missing.
- **Score** = 100 x (the weights of the criteria met) / (the weights of the criteria counted), rounded to a whole number.
- **Missing values.** A blank cell, or text where a number is needed, is missing. Either the criterion counts as not met, or it is left out of that account's math, so it is in neither the top nor the bottom of the fraction.
- **Must have.** A must-have counts toward the score like any other criterion. If it is not met, the account is Not a fit and its score is held just under the C cut-off, or its score is capped at a number you set and the tier follows the score.
- **Disqualify if true.** Not part of the score. An account that clearly matches one scores 0 and is Not a fit. A blank cell never disqualifies.
- **Tier.** A, B or C by the cut-offs. Below the C cut-off is Not a fit. An account with nothing to check shows "No score", not 0.
- **Numbers.** "1,200", "$4.5M", "250k" and "40%" are read as numbers. Text compares without regard to capitals or extra spaces.

The default cut-offs are A from 80, B from 60 and C from 40. They are examples, not a standard. Change them to suit your own list.

## The example

"Load an example" loads 60 made-up companies and this profile:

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

The best account is Yarrowgate Software at 100. Of the 33 that are Not a fit, 30 failed the must-have, 4 were disqualified (2 of them did both), and 1 scored below the C cut-off. The file has 20 blank cells and one employee count written as "about 200", and the coverage table shows where: employees is missing for 7 of 60 accounts, last funding year for 5, and country, tech used and annual revenue band for 3 each.

Every company in the example is invented.

## AI reasons

This mode is off until you use it. Nothing is sent unless you paste a key, press "Preview the first request", and then press Send.

- **Providers:** Anthropic (the Messages API) and OpenAI (the Chat Completions API). You pick the provider and type or pick a model id.
- **What is sent:** for each account you selected, the columns you ticked, plus your profile text. Nothing else. The page shows how many requests will be made and the exact body of the first one before anything is sent.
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
- The weights and cut-offs are yours. The defaults are examples, not a standard, and there is no data about other companies in the tool.
- "Is one of" needs the whole cell to match. Use "contains any of" for cells that hold a list.
- Files over 5 MB are refused. A file is cut at 10,000 accounts and 60 columns, and the page says so.
- A profile holds at most 20 criteria, and a criterion at most 40 values.
- AI mode sends at most 50 accounts in one run, and a cell longer than 500 characters is cut before it is sent.
- A model can be wrong, can be steered by text in a cell, and may answer differently each time.
- A browser or a password manager may still offer to save the key field, even though the page asks it not to.
- Nothing is saved. Reload the page and the accounts, the profile, the results and the key are gone, unless you copied a link or downloaded a file.

## Security

Rules mode cannot send your data anywhere, and the browser enforces that. AI mode can reach two fixed hosts and nothing else, and only after you preview and confirm. Details, the list of attacks it defends against and how to verify it are in [SECURITY.md](SECURITY.md).

## Run the tests

Needs Node 20 or newer. No install step.

```bash
node --test
```

There are 568 tests. They run on Linux and Windows on every push. No test calls a real provider or uses a real key.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `rules.js` | The criteria, the score, the tiers and the data coverage. No DOM |
| `csv.js` | Reads and writes CSV text, with size caps, and makes formula cells safe |
| `sample.js`, `sample-accounts.csv` | The 60 made-up companies and the example profile |
| `share.js` | Packs the profile into a link and reads it back, refusing anything malformed |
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
| `test/report.test.js` | Tests for the Markdown summary and the download's rows |
| `test/ai.test.js` | Tests for the prompt, the request for both providers, and replies that are hostile or malformed |
| `test/net.test.js` | Tests for the sender, with a stand-in for the browser's request function |
| `test/page.test.js` | A run of the page's own scripts against a stand-in page, with hostile links, cells and model replies |
| `test/security.test.js` | Tests that the security promises still hold |

## More free GTM tools

This is one of a series of open source GTM tools. Each one is free, has no signup, and keeps your data on your machine.

| Tool | What it does | Code |
|---|---|---|
| [GTM Systems Scorecard](https://seankhenry.com/tools/gtm-systems-scorecard) | Grades your go-to-market systems across six areas and ranks your own gaps. Runs in the browser. | [Source](https://github.com/shenrydev/GTM-Systems-Scorecard) |
| [Speed-to-Lead Calculator](https://seankhenry.com/tools/speed-to-lead-calculator) | How fast your team answers new leads, and what the delay costs. Runs in the browser. | [Source](https://github.com/shenrydev/speed-to-lead-calculator) |
| [CRM Dedupe Auditor](https://seankhenry.com/tools/crm-dedupe-auditor) | Finds likely duplicate records in a CRM export and says why each pair matched. Runs in the browser. | [Source](https://github.com/shenrydev/crm-dedupe-auditor) |
| [Rev Share and Payout Calculator](https://seankhenry.com/tools/rev-share-payout-calculator) | Partner payouts, tiers, holds and statements from one file. Runs in the browser. | [Source](https://github.com/shenrydev/rev-share-payout-calculator) |
| [Dedupe CLI](https://seankhenry.com/tools/dedupe-cli) | Finds duplicate records in a CRM export from the command line, and writes a cleaned copy. | [Source](https://github.com/shenrydev/Dedupe-CLI) |
| [GTM Agent Skills](https://seankhenry.com/tools/gtm-agent-skills) | Twelve skills that teach a coding agent common RevOps jobs. | [Source](https://github.com/shenrydev/gtm-agent-skills) |
| [GTM MCP Server](https://seankhenry.com/tools/gtm-mcp-server) | A read-only local MCP server with thirteen tools for CRM exports. | [Source](https://github.com/shenrydev/GTMMCPserver) |
| [RevOps Plugin for Claude Code](https://seankhenry.com/tools/revops-plugin) | The skills, an analyst agent and the server in one install. | [Source](https://github.com/shenrydev/RevOpspluginforClaudeCode) |
| [Awesome GTM Engineering](https://seankhenry.com/tools/awesome-gtm-engineering) | A curated list of open source GTM tools, with the license on every entry. | [Source](https://github.com/shenrydev/awesome-gtm-engineering) |
| [Agent Guardrail Starter](https://seankhenry.com/tools/agent-guardrail-starter) | A plan, limits, approval, a receipt and an undo between an automated agent and changes to your CRM records. | [Source](https://github.com/shenrydev/agent-guardrail-starter) |

## Contributing

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). New kinds of criteria and clearer wording are welcome.

## License

[MIT](LICENSE). Built by [Sean Henry](https://seankhenry.com).
