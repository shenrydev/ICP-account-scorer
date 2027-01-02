# ICP Account Scorer

[![Tests](https://github.com/shenrydev/ICP-account-scorer/actions/workflows/test.yml/badge.svg)](https://github.com/shenrydev/ICP-account-scorer/actions/workflows/test.yml)

Load a CSV of accounts, describe your ideal customer profile, and get every account scored 0 to 100 with a tier and the reasons.

It has two modes. Rules mode is the default: it runs entirely in your browser, needs no key and makes no network request. AI reasons is optional: with your own model API key, it asks a model for a second opinion on the accounts you pick.

No signup, no tracking, nothing stored.

**[Try the live demo](https://shenrydev.github.io/ICP-account-scorer/)**

## Screenshot

[![The built-in example: 60 made-up accounts scored against a profile of seven criteria, 9 of 60 in tier A, a bar chart and a table of the four tiers, the data coverage table, the missing data table with the count for each criterion by reason, the backtest with the win rate for each tier and each criterion, and the suggested weights beside the weights in use with the arithmetic for each](screenshot.png)](https://shenrydev.github.io/ICP-account-scorer/)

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
- **Missing data report:** for each criterion, how many accounts could not be checked on it and why: the file has no column for it, the cell is blank, or the cell holds text where a number is needed. For each account, "Why" names the criteria that could not be checked and the reason. The report is in the Markdown summary, and the scored CSV has a "Criteria not checked" column.
- **The reasons, for every account:** press "Why" under an account for each criterion, the value it saw and whether it was met.
- **A sortable table, tier counts and a chart:** the chart has the same numbers in a table under it.
- **Backtest, optional:** if your file has a column that says which accounts you won and lost, pick it and choose which values count as won and which as lost. The page shows the win rate and the count for each tier, says whether tier A won more often than B, C and Not a fit, and for each criterion sets the win rate when it was met against when it was not. Blanks and other values are left out and counted. A group with fewer than 5 accounts that have an outcome is marked as too small to read.
- **Suggested weights from the backtest, optional:** after a backtest, the page proposes a weight for each scored criterion from your own outcomes, by one stated rule, beside the weights in use and with the arithmetic for each. Nothing changes unless you press "Use the suggested weights". It is plain arithmetic in the page: no model and no request. It is refused under 30 accounts with an outcome, or under 5 won or 5 lost, and it comes with a warning that weights fitted to the same accounts they are tested on flatter the result.
- **Holdout check for the suggested weights, optional:** the accounts with an outcome are split into a fit part and a test part by a seeded, repeatable rule. The weights are fitted on the fit part alone, and the win rate of each tier is counted on the test part, beside the figure for weights fitted and counted on the same accounts. You set the share held back and the seed. It is refused when either part is too small, with the counts, and it lists what it does not show.
- **What would move an account up a tier:** "Move up a tier" under an account lists the criteria it does not meet now that would lift it to the next tier if they were met, smallest set first, with the score each set would give. It uses the weights and cut-offs in use. Rules only: no model and no request.
- **Changes since an earlier run:** pick a scored CSV this tool saved earlier, and the page lists the accounts whose tier or score is different now, the new accounts and the missing ones, matched on an account ID or the account name. "Download the changes as CSV" saves the list.
- **AI reasons, optional:** for the accounts you select, a model returns a fit score, a two sentence reason and one opening angle. The AI score sits next to the rules score and never replaces it.
- **Download scored CSV:** your original columns plus the score, the tier, the reasons and the criteria that could not be checked. With a backtest on, one more column says whether each account counted as won, lost or left out. If your file already has a column with one of the added names, the added one is numbered, so no two columns share a name.
- **Copy summary as Markdown, and print.** Both include the missing data report, and the backtest when it is on. In the Markdown an "@" before a letter or a digit is followed by an empty comment, so an email address or a handle in a cell cannot become a mention or a mail link where the summary is pasted.
- **Copy link to this ICP:** a link that opens the page with the same profile. It holds the profile only: no account data and no key. A profile too long for a link is refused with a message that points to the profile file, so a link that would open as nothing is never copied.
- **Save and load a profile as a file:** "Save profile as a file" downloads the profile as a small JSON file, and "Load a profile file" reads one back. The file holds the profile only: never accounts, never a key. A file that is not exactly the shape this tool writes is refused whole, with a message.
- **Load an example and Clear everything.**
- **Keyboard and screen reader friendly:** every control has a label, and the page works at 360 pixels wide.

## Use it

Open the [live demo](https://shenrydev.github.io/ICP-account-scorer/), or download this repository and open `index.html`. There is nothing to install and nothing to build.

1. Load your accounts, or press "Load an example".
2. Add a criterion for each thing that makes an account a good fit, and give it a weight.
3. Read the results. Change a criterion and every score updates as you type.
4. Optional: if the file says which accounts you won and lost, pick that column under the account name column to backtest the tiers. Under the backtest, read the suggested weights and the warning, and press "Use the suggested weights" only if you want them. Under that, the holdout check shows how weights fitted on one part of the accounts did on the other. Try more than one seed.
5. Optional: press "Move up a tier" under an account to see what would lift it to the next tier.
6. Optional: under "Changes since an earlier run", pick a scored CSV you downloaded from this tool before, to see what moved since then.
7. Optional: save the profile as a file, so you can load it next time or hand it to a colleague.
8. Optional: open "AI reasons", choose a provider, paste a key, preview the first request and send.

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

## Suggested weights

The backtest shows, for each criterion, the win rate when it was met against when it was not. The suggestion turns those gaps into weights by one rule, and shows every step:

- **Gap** = win rate when met minus win rate when not met, in points, rounded to one decimal.
- The largest gap gets the largest weight you use now. Every other weight is its gap divided by the largest gap, times that weight, rounded to one decimal.
- A gap that is not above 0 gets weight 0.
- A criterion with fewer than 5 accounts on either side keeps the weight it has. So does a criterion that checks the outcome column itself. A disqualifier has no weight and is not listed.
- It is refused under 30 accounts with an outcome, or under 5 won or 5 lost, and the page states the counts. Both numbers are plain floors, not a test of anything.
- It is a proposal. The current weight and the suggested weight sit side by side, and the profile changes only when you press "Use the suggested weights". After that the weights are ordinary weights: edit them, share them in a link, save them in a profile file.
- **Read the warning.** The weights are fitted to the same accounts the backtest counts, so the backtest will look better with them whether or not they hold up on other accounts. Check them on accounts that were not used. The page also names the smallest group compared and how far one account moves its win rate.
- No model is involved and nothing is sent. It is arithmetic on counts already on the page.

## The holdout check

The suggested weights are fitted to the same accounts the backtest counts, so the backtest flatters them. The holdout check keeps some accounts back.

- **The split.** Only accounts with an outcome take part. The won accounts, in the order of the file, are shuffled by a small fixed number generator started from the seed, then the lost accounts by the same generator. The first share of each list goes to the test part, rounded to the nearest account, and the rest to the fit part. Won and lost are split apart so both parts keep about the same win rate.
- **Repeatable.** The same file, share and seed always give the same two parts. Nothing reads a clock or a random source. The share is a whole percent from 10 to 50 and starts at 30. The seed is a whole number from 0 to 999999 and starts at 1. Neither is part of the profile, a link or a profile file.
- **Fit, then test.** The weights are worked out on the fit part alone, by the same rule as the suggested weights. Every account is then scored with them, and the win rate of each tier is counted on the test part only.
- **Side by side.** For each tier the page shows four groups: the test part with the weights in use, the test part with the weights fitted on the fit part, every account with the weights in use, and every account with weights fitted on all of them. The last is the same-accounts figure the suggested weights already gave. It is flattered by the fitting. The test part's figure is not.
- **Floors.** The fit part needs at least 30 accounts with an outcome, with at least 5 won and 5 lost. The test part needs at least 10, with at least 5 won and 5 lost. Under that the check is refused and the page states the floors and the counts of both parts. They are plain floors, not a test of anything. Within the check, a group under 5 is marked as too small to read, and when tier A in the test part is under 5 the page says the split shows nothing either way about tier A.
- **"Use the weights fitted on the fit part"** puts those weights into the profile. Nothing changes without that press.
- **What it does not show.** The test part is small. Another seed gives another split and can give another answer, and if you keep the seed that looks best, you have fitted to the test part too. Both parts come from one file: the same period, the same team and the same choice of which accounts to work. The criteria and the cut-offs were chosen with every account in view, so only the weights were kept away from the test part. It counts what happened, and makes no claim that a gap is real or that the profile caused it.
- No model is involved and nothing is sent.

## What would move an account up a tier

- For each account below tier A, the page looks for sets of criteria the account does not meet now, or could not be checked on, that would lift it to the next tier if they were met. It uses the same arithmetic as the score, with the weights and cut-offs in use.
- **Smallest set first.** Sets of one criterion are tried, then two, and so on. A set that holds a smaller set already found is not listed. Up to 3 sets are listed, with a count of any others of the same size, and each comes with the score and the tier it would give.
- **Must-haves.** When a failed must-have makes an account Not a fit, that must-have is in every set. A must-have that could not be checked counts as failed only when missing values are counted as not met. When they are left out of the score, such a must-have holds nothing back, so it is not put in every set. When a failed must-have only caps the score, it is in a set only if the cap is in the way.
- **Disqualifiers.** An account that matches a disqualifier would first have to stop matching it. The page says so, and then lists what else it would need, or says that this alone is enough.
- **What each criterion is now.** Each one is marked as not met, a blank cell, an unreadable value, or a column the file does not have. A criterion with weight 0 is never offered.
- **Two criteria on the same column.** Meeting a criterion means giving its column a value, and every other criterion on that column is then checked against the same value. So for each column a set touches, the page finds one value that meets all of the set's criteria on it, works out every other check on that column for that value, and names the score a rescore of the changed row gives. A criterion that was left out of the score for a blank cell is counted once the cell is filled, and one that was met may no longer be. When another check changes, the line says so and names the value used, as in "Worked out with employees set to 1000: employees is between 50 and 500 would then be checked and not met." Among the values that meet a set, the page takes one that matches no disqualifier on the column if it can, and then one that changes the other checks the least. A set that no one value can meet, such as two ranges on one column that do not overlap, is not offered. If nothing gets the account there for that reason, the page says so.
- The search stops after 4,000 sets for one account. If it stops early, the page says so and gives one set that works if it finds one, which may not be the smallest.
- It says what the arithmetic needs. It does not say an account can change, or that it should.

## Changes since an earlier run

- Pick a file saved earlier with "Download scored CSV". It is read in the page, like the file of accounts, and is not uploaded. It must have the "ICP score" and "ICP tier" columns this tool adds, or it is refused.
- **Matching.** Accounts are matched on one column that both files have. The page picks an ID column if it finds one ("account id", "record id", "id", "domain" and similar), or else the account name column, and you can change it. Values match without regard to capitals or extra spaces.
- **What is listed.** Accounts that moved up a tier or moved down a tier, then accounts that had no score and are scored now ("Now scored") and accounts that had a score and have none now ("No longer scored"), then accounts that changed score within a tier, then new accounts and accounts that are missing now. "No score" is not a tier, so a move to or from it is never called a tier up or a tier down. The page shows the first 100, tier moves first, and the download has every one.
- **What is left out, and counted.** An account whose matching value is blank, or is in more than one row of either file, cannot be matched one to one, so it is left out and never guessed. So is an earlier row whose score or tier is not one this tool writes.
- **The download.** `icp-account-scorer-changes.csv` has these columns: Matched on, Account, Change, Earlier score, Earlier tier, Score now, Tier now, Score change. Formula cells are made safe, as in the scored CSV. A cell that starts with a plus sign is left as it is only when nothing but digits and spaces follow, as in +1 555 010 0199, or when it is a plain signed number. One with a hyphen, a dot or a bracket, as in +1-555-123-4567, gets a leading apostrophe.
- It compares the scores saved in the earlier file with the scores on the page now. A change can come from the account's data, from an edit to the profile, or from both. The earlier file does not hold the profile it was scored with, so the page cannot say which.
- The scored CSV itself has not changed: the same columns, in the same order.

## Missing data report

A score is only as good as the cells behind it. The report says where the gaps are.

- **By criterion:** how many accounts could not be checked on it, split three ways. "Column not mapped" means the file has no column for the criterion. "Blank cell" means the cell is empty. "Unreadable value" means the cell holds text where a number is needed.
- **By account:** "Why" under an account names each criterion that could not be checked and the reason. The scored CSV has the same in a "Criteria not checked" column, and the Markdown summary lists the first 25 such accounts, best first.
- An "is not blank" check on a blank cell is checked and not met. It is not missing data.
- It only counts what the scoring already found, so the report and the scores cannot disagree.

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

The missing data report for the example: 15 of 60 accounts have at least one criterion that could not be checked, 21 checks in all.

| Criterion | Could not be checked | Column not mapped | Blank cell | Unreadable value |
|---|---|---|---|---|
| industry is one of: Software, Fintech | 0 of 60 | 0 | 0 | 0 |
| employees is between 50 and 500 | 7 of 60 | 0 | 6 | 1 |
| country is one of: United States, Canada, United Kingdom | 3 of 60 | 0 | 3 | 0 |
| tech used contains any of: Salesforce, HubSpot | 3 of 60 | 0 | 3 | 0 |
| last funding year is at least 2022 | 5 of 60 | 0 | 5 | 0 |
| annual revenue band is not blank | 0 of 60 | 0 | 0 | 0 |
| tech used contains any of: Spreadsheets only (disqualifier) | 3 of 60 | 0 | 3 | 0 |

The suggested weights for the example, from its 47 accounts with an outcome (16 won and 31 lost). The largest gap is 29.8 points and the largest weight in use is 3:

| Criterion | Weight now | Suggested | The arithmetic |
|---|---|---|---|
| industry is one of: Software, Fintech | 3 | 3 | 48% - 18.2% = 29.8. 29.8 / 29.8 x 3 = 3 |
| employees is between 50 and 500 | 3 | 2.8 | 40% - 12.5% = 27.5. 27.5 / 29.8 x 3 = 2.8 |
| country is one of: United States, Canada, United Kingdom | 2 | 2.4 | 42.9% - 18.8% = 24.1. 24.1 / 29.8 x 3 = 2.4 |
| tech used contains any of: Salesforce, HubSpot | 2 | 2.6 | 46.2% - 20% = 26.2. 26.2 / 29.8 x 3 = 2.6 |
| last funding year is at least 2022 | 1 | 0 | 28.6% - 36.7% = -8.1. Not above 0, so 0 |
| annual revenue band is not blank | 1 | 1 (kept) | 3 accounts did not meet it, fewer than 5 |

Press "Use the suggested weights" and the tiers become 9 A, 7 B, 10 C and 34 Not a fit, and tier A goes from 6 won of 8 (75%) to 7 won of 9 (78%). That is the flattery the warning is about: the weights were fitted to these same 47 accounts, and the smallest group compared has 8 accounts, where one account moves the win rate by about 13 points.

The holdout check for the example, with 30% held back and seed 1. The fit part is 33 accounts (11 won and 22 lost) and the test part is 14 accounts (5 won and 9 lost):

| Tier | Test part, weights in use | Test part, weights fitted on the fit part | All accounts, weights in use | All accounts, weights fitted on all of them |
|---|---|---|---|---|
| A | 2 of 4 (50%), too small to read | 2 of 3 (67%), too small to read | 6 of 8 (75%) | 7 of 9 (78%) |
| B | None | 0 of 3 (0%), too small to read | 4 of 7 (57%) | 3 of 5 (60%) |
| C | 1 of 3 (33%), too small to read | 1 of 1 (100%), too small to read | 2 of 7 (29%) | 2 of 8 (25%) |
| Not a fit | 2 of 7 (29%) | 2 of 7 (29%) | 4 of 25 (16%) | 4 of 25 (16%) |

| Criterion | Weight now | Fitted on all accounts | Fitted on the fit part |
|---|---|---|---|
| industry is one of: Software, Fintech | 3 | 3 | 3 |
| employees is between 50 and 500 | 3 | 2.8 | 1.5 |
| country is one of: United States, Canada, United Kingdom | 2 | 2.4 | 2.9 |
| tech used contains any of: Salesforce, HubSpot | 2 | 2.6 | 1.4 |
| last funding year is at least 2022 | 1 | 0 | 0 |
| annual revenue band is not blank | 1 | 1 (kept) | 1 (kept) |

With 47 accounts with an outcome, the example is too small for the check to say anything about tier A: the test part has 4 tier A accounts with the weights in use and 3 with the fitted weights, both under 5, and the page says so. That is the honest answer for a file this size. The weights move a lot between the two fits, which is its own warning. A share of 10%, 20%, 40% or 50% is refused for the example, because one part falls under its floor.

What would move the example's accounts up a tier: 9 accounts are in tier A already. Of the other 51, 50 are one criterion from the next tier, and for 30 of those the criterion is the must-have. 4 match the disqualifier and would first have to stop matching it, which for 1 of them is enough on its own. Kestrelwood Data Systems, at 75 in tier B, would reach tier A with either of two criteria: "tech used contains any of: Salesforce, HubSpot" (the score would be 92) or "last funding year is at least 2022" (the score would be 83).

Changes since an earlier run, for the example: download the scored CSV, press "Use the suggested weights", and pick the downloaded file as the earlier run. All 60 accounts match on the company column: 2 moved up a tier, 5 moved down a tier, 25 changed score within a tier and 28 did not change. None is new or missing.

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
- Suggested weights are fitted to the same accounts the backtest counts, which flatters the backtest. They are a starting point to check against accounts that were not used, not a finding.
- The holdout check tests weights on accounts they were not fitted to, but the test part is small, comes from the same file and changes with the seed. A good result on it is not a result on accounts from anywhere else.
- "Move up a tier" is arithmetic on your own weights and cut-offs. It does not know whether an account can change, and a criterion on a column the file does not have cannot be met from that file.
- When a set touches a column that two or more criteria read, the score named holds for the value the line names. Another value that meets the same set can give another score. The page tries up to 120 values for a column, taken from the numbers and words of the criteria on it, so with many criteria on one column it can miss a value that would meet a set, and then that set is not offered.
- "Stop matching the disqualifier" is taken to leave the other checks on the disqualifier's column as they are, unless the set itself changes that column.
- The comparison with an earlier run cannot tell a change in an account's data from a change to the profile. It matches on one column, and an account whose value there is blank or repeated is left out and counted.
- The comparison reads an earlier file of up to 5 MB, 80 columns and 10,000 accounts, and the page lists the first 100 changes. The download has every one.
- A profile with many long values can be too long for a link. The page says so and copies nothing. Save the profile as a file instead.
- The backtest lists the 20 most common values of the outcome column. An account with a rarer value is left out and counted.
- A profile file over 512 KB is refused. The largest profile this tool can save is smaller than that.
- The weights and cut-offs are yours. The defaults are examples, not a standard, and there is no data about other companies in the tool.
- "Is one of" needs the whole cell to match. Use "contains any of" for cells that hold a list.
- A file over 5 MB, or with more than 60 columns, is refused with a message. A file with more than 10,000 accounts is cut at 10,000, and the page says so.
- A profile holds at most 20 criteria, and a criterion at most 40 values.
- AI mode sends at most 50 accounts in one run, and a cell longer than 500 characters is cut before it is sent.
- A model can be wrong, can be steered by text in a cell, and may answer differently each time.
- A browser or a password manager may still offer to save the key field, even though the page asks it not to.
- Nothing is saved by the page. Reload it and the accounts, the profile, the earlier file, the results and the key are gone, unless you copied a link, saved the profile as a file or downloaded the scored CSV.

## Security

Rules mode cannot send your data anywhere, and the browser enforces that. AI mode can reach two fixed hosts and nothing else, and only after you preview and confirm. Details, the list of attacks it defends against and how to verify it are in [SECURITY.md](SECURITY.md).

## Run the tests

Needs Node 20 or newer. No install step.

```bash
node --test
```

There are 932 tests. They run on Linux and Windows on every push. No test calls a real provider or uses a real key.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `rules.js` | The criteria, the score, the tiers, the data coverage, the missing data report and what would move an account up a tier. No DOM |
| `csv.js` | Reads and writes CSV text, with size caps, and makes formula cells safe |
| `sample.js`, `sample-accounts.csv` | The 60 made-up companies, their invented outcomes and the example profile |
| `share.js` | Packs the profile into a link and reads it back, refusing anything malformed |
| `profile.js` | Writes the profile as the text of a JSON file and reads one back, refusing anything malformed |
| `backtest.js` | Counts the win rate for each tier and each criterion against an outcome column, works out the suggested weights, and runs the holdout check. No DOM |
| `compare.js` | Sets the scores on the page beside an earlier scored CSV: what moved, what is new and what is missing. No DOM |
| `report.js` | Builds the Markdown summary and the rows of the scored CSV, and escapes every value |
| `ai.js` | Builds the prompt and the request for each provider, and checks every reply. Makes no request |
| `net.js` | The only file that makes a request. Two fixed addresses, a concurrency cap, a time limit and Stop |
| `chart.js` | Draws the tier counts as plain SVG bars |
| `app.js` | Connects the page to all of the above |
| `guard.js` | Keeps the page hidden if another site tries to embed it |
| `style.css` | Styles, light and dark, and the print layout |
| `test/rules.test.js` | Tests for the scoring rules, the missing data report and what would move an account up a tier |
| `test/csv.test.js` | Tests for the CSV reader and writer |
| `test/sample.test.js` | Tests that the example gives the figures in this file |
| `test/share.test.js` | Tests for the link, with hostile input |
| `test/profile.test.js` | Tests for the profile file, with hostile input |
| `test/backtest.test.js` | Tests for the backtest: the counts, what is left out, the small-group warnings, the suggested weights and the holdout check |
| `test/compare.test.js` | Tests for the change between two runs, with hostile files |
| `test/report.test.js` | Tests for the Markdown summary and the download's rows |
| `test/ai.test.js` | Tests for the prompt, the request for both providers, and replies that are hostile or malformed |
| `test/net.test.js` | Tests for the sender, with a stand-in for the browser's request function |
| `test/page.test.js` | A run of the page's own scripts against a stand-in page, with hostile links, cells and model replies |
| `test/security.test.js` | Tests that the security promises still hold |

## More free GTM tools

This is one of a series of open source GTM tools. Each one is free, has no signup, and keeps your data on your machine. Three of them can optionally send text you pick to a model provider, with your own key, and only when you turn that on.

| Tool | What it does | Code |
|---|---|---|
| [Speed-to-Lead Calculator](https://seankhenry.com/tools/speed-to-lead-calculator) | How fast your team answers new leads, and what the delay costs. Runs in the browser. | [Source](https://github.com/shenrydev/speed-to-lead-calculator) |
| [CRM Dedupe Auditor](https://seankhenry.com/tools/crm-dedupe-auditor) | Finds likely duplicate records in a CRM export and says why each pair matched. Runs in the browser. | [Source](https://github.com/shenrydev/crm-dedupe-auditor) |
| [Rev Share and Payout Calculator](https://seankhenry.com/tools/rev-share-payout-calculator) | Partner payouts, tiers, holds and statements from one file. Runs in the browser. | [Source](https://github.com/shenrydev/rev-share-payout-calculator) |
| [Dedupe CLI](https://seankhenry.com/tools/dedupe-cli) | Finds duplicate records in a CRM export from the command line, and writes a cleaned copy. | [Source](https://github.com/shenrydev/Dedupe-CLI) |
| [GTM Agent Skills](https://seankhenry.com/tools/gtm-agent-skills) | Skills that teach a coding agent common RevOps jobs. | [Source](https://github.com/shenrydev/gtm-agent-skills) |
| [GTM MCP Server](https://seankhenry.com/tools/gtm-mcp-server) | A read-only local MCP server with tools for CRM exports. | [Source](https://github.com/shenrydev/GTMMCPserver) |
| [RevOps Plugin for Claude Code](https://seankhenry.com/tools/revops-plugin) | The skills, an analyst agent and the server in one install. | [Source](https://github.com/shenrydev/RevOpspluginforClaudeCode) |
| [Awesome GTM Engineering](https://seankhenry.com/tools/awesome-gtm-engineering) | A curated list of open source GTM tools, with the license on every entry. | [Source](https://github.com/shenrydev/awesome-gtm-engineering) |
| [Agent Guardrail Starter](https://seankhenry.com/tools/agent-guardrail-starter) | A plan, limits, approval, a receipt and an undo between an automated agent and changes to your CRM records. | [Source](https://github.com/shenrydev/agent-guardrail-starter) |
| [GTM Systems Scorecard](https://seankhenry.com/tools/gtm-systems-scorecard) | Grades your go-to-market systems across six areas and ranks your own gaps. Runs in the browser. | [Source](https://github.com/shenrydev/GTM-Systems-Scorecard) |
| [Reverse Funnel Calculator](https://seankhenry.com/tools/reverse-funnel-calculator) | Works back from a revenue target to the deals, meetings and leads it takes, and the date each must exist by. Runs in the browser. | [Source](https://github.com/shenrydev/reverse-funnel-calculator) |
| [Pipeline Coverage Calculator](https://seankhenry.com/tools/pipeline-coverage-calculator) | Whether you have enough pipeline to hit the number, and how much more you need if you do not. Runs in the browser. | [Source](https://github.com/shenrydev/pipeline-coverage-calculator) |
| [Account Research Brief](https://seankhenry.com/tools/account-research-brief) | Turns the text you paste about one account into a one-page brief in six sections, with every signal quoted from your own text. Runs in the browser. | [Source](https://github.com/shenrydev/account-research-brief) |
| [Call Transcript to CRM Notes](https://seankhenry.com/tools/call-transcript-to-crm-notes) | Turns one sales call transcript into CRM-ready notes in seven sections, with every next step quoted as it was said. Runs in the browser. | [Source](https://github.com/shenrydev/call-transcript-to-crm-notes) |
| [Sales Capacity Planner](https://seankhenry.com/tools/sales-capacity-planner) | How many reps you need, hired by when, to hit the number, with capacity month by month. Runs in the browser. | [Source](https://github.com/shenrydev/sales-capacity-planner) |
| [CAC Payback and LTV Calculator](https://seankhenry.com/tools/cac-payback-ltv-calculator) | What a customer costs to win, how long it takes to earn that back, and what a customer is worth, with the definition in use shown. Runs in the browser. | [Source](https://github.com/shenrydev/cac-payback-ltv-calculator) |
| [Sales Commission Calculator](https://seankhenry.com/tools/sales-commission-calculator) | What each rep is paid on a set of closed deals under a tiered plan, with quota, tiers, a cap and a draw, and the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/sales-commission-calculator) |
| [Discount Impact Calculator](https://seankhenry.com/tools/discount-impact-calculator) | What a discount does to margin per deal and how many more deals it takes to make the same total margin, with the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/discount-impact-calculator) |
| [Outbound Math Calculator](https://seankhenry.com/tools/outbound-math-calculator) | How many accounts, contacts, replies and touches it takes to hold the meetings you need, from your own rates, with a check against the team's time. Runs in the browser. | [Source](https://github.com/shenrydev/outbound-math-calculator) |

## Contributing

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). New kinds of criteria and clearer wording are welcome.

## License

[MIT](LICENSE). Built by [Sean Henry](https://seankhenry.com).
