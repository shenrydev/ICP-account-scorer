# Security

This tool has two modes, and they make different promises.

- **Rules mode** (the default) sends nothing anywhere.
- **AI reasons** (optional) sends the data you choose to the model provider you choose, with a key you supply, and only after you preview the first request and confirm.

## What Rules mode does with your data

Nothing leaves your browser.

- There is no server, no database, no login, no cookies, no storage and no analytics.
- The page has no third-party scripts, fonts or images.
- Your accounts, your profile and the results live only in the open page. Reload the page and they are gone.
- The address bar does not change while you type, so nothing you type ends up in browser history.
- The example is built into the page. Loading it makes no request.
- A download is built by the page and handed to your browser to save on your device. It happens only when you press the download button, and it makes no request.
- The backtest is counting done in the page, on the accounts and the scores already there. It makes no request, and it is not part of anything AI mode sends.
- The suggested weights are arithmetic done in the page on the backtest's counts and the weights in use. No model is involved, it makes no request, and it is not part of anything AI mode sends. A weight changes only when you press "Use the suggested weights".
- The holdout check is arithmetic done in the page on the scores, the outcomes and the weights in use. The split is made by a fixed rule started from the seed you set, with no clock and no random source. No model is involved, it makes no request, and it is not part of anything AI mode sends. Its weights go into the profile only when you press "Use the weights fitted on the fit part".
- "Move up a tier" is arithmetic done in the page on the profile and each account's own checks. No model is involved and it makes no request.
- "Changes since an earlier run" reads a scored CSV you pick, here in the page. It is not uploaded. It goes through the same CSV reader as the file of accounts, and a file without the two columns this tool adds is refused. It is kept in the page's memory until you remove it, press "Clear everything" or reload. It is never part of a link, a profile file, the scored CSV, the summary or anything AI mode sends. "Download the changes as CSV" builds a file in the page under one fixed name, with formula cells made safe.
- The missing data report is counting done in the page on the scores already there. It makes no request. It is in the summary you copy and the file you download.
- "Save profile as a file" downloads the profile as a JSON file with one fixed name. Like the link, the file holds the profile only: its name, its description, the criteria and the settings. It never holds account data or a key. The code that writes it copies those named parts and nothing else.
- "Load a profile file" reads a file you pick, here in the page. It is not uploaded. The text must be the exact shape this tool writes, and every value goes through the same checks as a shared link, or the whole file is refused and nothing changes.
- "Copy summary as Markdown" puts text on your clipboard when you press it, or shows it in a read-only box when the clipboard is not available. The page never reads your clipboard.
- "Copy link to this ICP" builds a link with the profile after the `#`. Browsers do not send that part of an address to any server. The link holds the profile only: its name, its description, the criteria and the settings. It never holds account data or a key. When someone opens the link, the page reads the profile and then removes it from the address. Before a link is copied, the page checks that it could open it again. A profile too long for a link is refused with a message, and nothing is copied.

## What AI mode does with your data

- A content security policy in `index.html` sets `default-src 'none'` and `connect-src https://api.anthropic.com https://api.openai.com`. Those two hosts are the only places the page can connect to. The browser itself refuses every other address, including this project's author.
- Requests go straight from your browser to the provider you picked. There is no server of ours in between. We never receive your accounts, your profile or your key.
- One file, `net.js`, is the only file that makes a request. It can call two fixed addresses, written as constants: `https://api.anthropic.com/v1/messages` and `https://api.openai.com/v1/chat/completions`. Neither is built from anything typed, loaded or received.
- What is sent, for each account you selected: the columns you ticked, your profile text and the list of criteria, a fixed instruction, and the model id. Nothing else from the file.
- Before anything is sent, the page states how many requests it will make and to which host, and shows the exact body of the first request. Any change after that removes the preview, and Send needs a fresh one. That includes picking a different outcome column and accepting suggested weights.
- The columns you tick are kept by their position in the file, never by their name, so a column cannot be sent in place of another with the same name. Repeated column names in a file are numbered until each is unique.
- The outcome column is never ticked for you. If you make a column the outcome column after ticking it, the tick is taken off, and it is sent only if you tick it again.
- If a later run fails for an account, its earlier AI score is taken off the page and the failure is shown in its place. An account a later run never reached keeps what it had.
- Requests run three at a time, each with a one minute limit, at most 50 in a run. "Stop" drops what is in flight and sends nothing more. A refused key stops the run at once. A "slow down" reply is retried twice and then stops the run.
- Requests carry no cookies, follow no redirects and send no referrer.

### Your key

- It is typed into a password field with `autocomplete="off"` and held in one JavaScript variable in the page's memory.
- It is never written to storage, a cookie, the address, the share link, a download, the summary, the console or any other part of the page.
- It is passed to one function, the request builder in `ai.js`, which puts it in one header: `x-api-key` for Anthropic, `authorization` for OpenAI. It is never in a request body or an address. The preview is built by a function that is not given the key.
- "Forget key" and "Clear everything" clear it. It is gone on reload.
- Error messages are fixed text. A provider's own error text, which could repeat part of a key, is never shown.
- **Create a restricted key just for this, with a low spending limit and only the access it needs, and revoke it when you are done.**

### What the provider sees

The provider receives the account data you chose to send and handles it under its own terms and data retention settings. This tool has no say in that. Read them before you send data about real companies or people.

## How to check this yourself

1. Open the page, then open your browser's developer tools and select the Network tab.
2. Load the example, edit the profile, change the backtest's column and values, accept the suggested weights, change the holdout check's share and seed, open "Move up a tier" under an account, copy a summary, copy a link, download the scored file, pick it as the earlier run, download the changes, and save and load a profile file. No requests appear.
3. In AI mode, preview a request. Still no requests. Press Send, and the only requests are to the one provider host you picked.
4. In the Console tab, run `fetch("https://example.com")`. The browser refuses it and names the policy.
5. Read the source. It is fourteen small files: `index.html`, `guard.js`, `csv.js`, `rules.js`, `sample.js`, `share.js`, `profile.js`, `backtest.js`, `compare.js`, `report.js`, `ai.js`, `net.js`, `chart.js`, `app.js`. Search them for `fetch`: it is in `net.js` alone.
6. Save a profile as a file and open it in a text editor. It holds the profile and nothing else.

You can also download the repo, turn off your internet connection, and open `index.html`. Rules mode works the same.

## What it defends against

| Attack | Defense |
|---|---|
| Your accounts being sent somewhere in Rules mode | No code in Rules mode makes a request, and a test runs the page and counts none. The policy would refuse any address but the two provider hosts. |
| Data being sent to a host other than the provider you picked | The policy's `connect-src` lists exactly two hosts. `net.js` looks the address up by a fixed name in a frozen list of two, and a test checks that no other file can make a request. |
| More data being sent than you expect | Only ticked columns of selected accounts are sent. The count and the exact first body are shown first, and a change after the preview cancels it. Ticked columns are kept by position, so two columns with the same name cannot stand in for each other. |
| A won or lost column being sent because it was ticked before it became the outcome column | Picking an outcome column takes any open preview away and takes that column's tick off. It is sent only if it is ticked again after that. |
| An old AI score staying on screen after a newer attempt failed | A failed attempt clears the earlier result for that account and shows the failure. |
| A link that says it was copied but opens as an empty page | The page checks the link it built with the same reader that opens links, and refuses to copy one that is too long or would not open. |
| Two columns of the download sharing a name, so a later tool reads the wrong one | An added column whose name the file already uses is numbered until it is free. The file's own names are not changed. |
| Weights being changed without you choosing to | The suggestion and the holdout check are shown beside the weights in use. A test pins that a weight is set in two places only: the weight field as you type, and one function that the two accept buttons call. Typing a share or a seed changes no weight. |
| A hostile earlier scored CSV: markup, script, formulas, odd names such as `__proto__`, repeated or blank IDs, made-up scores, or a huge file | A file over 5 MB is refused before it is read. The text goes through the same CSV reader as a file of accounts, and must have the two columns this tool adds or it is refused with a fixed message that repeats nothing from it. A score must be a whole number from 0 to 100 and a tier one of the five this tool writes, or that row is left out and counted. Values are matched as plain text in lists with no inherited names. They are placed on the page as plain text and made safe in the download. A value that is blank or repeated is left out and counted, never guessed. |
| The earlier file leaking into a link, a profile file or a request | It is held in one variable that the link, the profile file, the scored CSV, the summary and the request builder are never given. A test runs the page and checks each of them. |
| A split that changes from one look to the next, so a result cannot be checked | The holdout split reads no clock and no random source. The same file, share and seed always give the same parts, and a test pins the example's split account by account. |
| The key leaking through storage, a link, a download, the page or a log | It lives in one variable. Tests pin every line that uses it, check that no file uses storage, cookies or the console, and run the page to check the key is in no element, link, download or copied text. |
| The key leaking through an error message | `net.js` drops the text of every error and never reads a header back. `ai.js` answers with fixed messages and never repeats a provider's error text. |
| The key being used to inject a header | A key must be one line of 8 to 400 printable characters with no spaces, or no request is built. |
| A CSV cell that tries to instruct the model (prompt injection) | The account is sent as JSON inside one marked block, with `<` and `>` escaped so a cell cannot close the block, and the instruction tells the model to treat it as data. This lowers the risk and does not remove it, so the AI score is advisory, is checked to be a whole number from 0 to 100, is never mixed into the rules score and never changes a tier. |
| A model reply that holds script, markup or a formula | The reply must be JSON with a whole-number score from 0 to 100 and two pieces of text, or it is not used. Text is cut at a fixed length, stripped of control characters, placed on the page as plain text, escaped in Markdown and neutralized in the CSV. |
| A hostile shared link: script, markup or odd values after the `#` | One function reads it. It must be `icp=` followed by a base64url list of the exact shape the page writes, no longer than 12,000 characters, with every value of the right type and in range. Anything else is ignored whole. Text from a link only ever becomes the value of a field or plain text. |
| A hostile profile file: markup, script, odd names such as `__proto__`, extra parts, wrong types or a huge file | One function reads it. A file over 512 KB is refused before it is read, and text over that length before it is parsed. The JSON must have exactly the names this tool writes at every level, with numbers as numbers, and then every value passes the same check as a shared link. Anything else is refused whole with a fixed message that repeats nothing from the file, and the profile on the page stays as it was. Text from a file only ever becomes the value of a field or plain text. |
| Accounts or a key ending up in a profile file | The file is built by a function that is given the profile alone and copies only its named parts. Tests check the saved file for account names and for the key. |
| An outcome value chosen to break the backtest, such as `__proto__` or markup | Values are compared as text in plain lists, never used as a name to look anything up, and are placed on the page as plain text. |
| Script injection into the page from a file, a link or a model | The page never builds HTML from text. Trusted Types is enforced, so browsers that support it refuse to let any script do so. |
| Running text as code | The policy blocks `eval` and similar. Inline scripts and inline styles are blocked too. |
| A cell that a spreadsheet would run as a formula when you open the scored CSV | The download is written by one function. A text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe, unless it is a plain signed number, or a plus sign followed by nothing but digits and spaces, as a phone number such as +1 555 010 0199 is written. A phone number with a hyphen, a dot or a bracket in it, such as +1-555-123-4567, gets the apostrophe, because a spreadsheet could work it out as a sum. |
| Markdown, markup or a link inside a cell, copied in the summary | Every value goes through one escape function. Line breaks become spaces, so a value cannot start a heading or a table row, and a bare address is not turned into a link. An "@" before a letter or a digit of any script is followed by an empty comment, so an email address or a handle in a cell cannot become a mention or a mail link where the summary is pasted. |
| A very large file or reply that freezes the page | A file over 5 MB or with more than 60 columns is refused, and a file is cut at 10,000 accounts. A reply is cut at a fixed size before it is read. |
| Another site embedding the tool to trick you (clickjacking) | The page stays hidden unless it is the top-level page. |
| A download with a misleading name | Each of the three downloads, the scored CSV, the changes CSV and the profile file, has its own fixed file name. No typed text is used in any of them. |
| A value chosen to break the page's own code, such as `__proto__` | Columns are matched by position, the profile is a plain list, and a provider is looked up only among the two the page defines. |
| A compromised dependency | There are none. |
| Tracking or data left behind | No cookies, no storage, no analytics, and nothing written to the address while you type. |

Tests in `test/security.test.js`, `test/page.test.js`, `test/profile.test.js`, `test/backtest.test.js`, `test/compare.test.js`, `test/ai.test.js` and `test/net.test.js` check these on every change, so a later edit cannot quietly remove one. No test calls a real provider or uses a real key: the sender is tested with a stand-in for the browser's request function.

## Limits you should know

- This is a static page hosted on GitHub Pages. Whoever controls this repository controls what the demo serves, and a page you paste a key into can use that key. If that matters to you, download the files, read them, and run your own copy.
- A key in a browser page can be read by that page's scripts and by browser extensions you have installed. That is why the advice is a restricted key with a low spending limit, revoked afterwards.
- A browser or a password manager may still offer to save the key field, even though the page asks it not to.
- The policy allows the two provider hosts, not just the two addresses. A policy set in a page cannot be narrower than that in every browser, so the single address for each host is fixed in `net.js` and pinned by tests.
- Marking account data as data lowers the chance that text in a cell steers the model. It cannot rule it out. Treat the AI score, reason and opening angle as a draft to check.
- The frame protection relies on script, because GitHub Pages cannot send the response header that does this job natively. It fails closed: if scripts are disabled, the page stays hidden.
- A downloaded file is an ordinary file on your device. It holds your accounts and their scores. Whoever you send it to can read them.
- A shared link contains the profile. Anyone who has the link can read it, and it is stored in the history of any browser that opens it.
- A profile file is an ordinary file on your device. It holds the profile, including its description. Whoever you send it to can read it.
- A profile file from someone else can only change the profile on the page: the criteria, the weights, the settings and the text. Read the criteria after you load one, as you would with a link.
- Suggested weights are fitted to the same accounts the backtest counts. That flatters the backtest, and it is a judgment risk, not a data risk: check them against accounts that were not used.
- The holdout check lowers one risk, weights that only fit the accounts they came from, and does not remove it. It is a judgment aid on one small file, and trying many seeds and keeping the best one brings the risk back.
- An earlier scored CSV is an ordinary file that holds accounts and their scores. The page reads the one you pick and keeps it in memory until you remove it or reload. The changes download holds account names and scores from both runs, so check it before you share it.
- The comparison trusts the earlier file's scores as written. Someone who edits that file can make the list of changes say anything, so use a file you saved yourself.
- The backtest shows counts from your own file on your own screen. It is included in the summary you copy and the file you download, so check both before you share them.
- Text on your clipboard can be read by whatever you paste it into.

## Supply chain

- Zero runtime dependencies and zero build step. What is in the repo is what runs.
- The test workflow pins its one GitHub Action to a commit and has read-only permissions. It uses no secrets.

## Reporting a problem

Open a private report from the repository's Security tab, under "Report a vulnerability". Please do not open a public issue for security problems.
