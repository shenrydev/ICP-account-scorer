// Tests for the Markdown summary and the rows of the scored CSV.
const test = require("node:test");
const assert = require("node:assert/strict");
const Report = require("../report.js");
const Rules = require("../rules.js");
const Csv = require("../csv.js");
const Sample = require("../sample.js");

const table = Csv.parse(Sample.TEXT);
const icp = Rules.normalizeIcp(Sample.ICP);
const result = Rules.scoreAll(icp, table);
const context = (over) => Object.assign({ icp, table, nameIndex: 0, lines: Rules.describeIcp(icp), tiers: Rules.TIERS, noScore: Rules.NO_SCORE, ai: [] }, over);

const EXPECTED = `## ICP Account Scorer: Example: mid-size software and fintech

60 accounts scored against 7 criteria.

| Tier | Accounts | Share |
|---|---|---|
| A | 9 | 15% |
| B | 9 | 15% |
| C | 9 | 15% |
| Not a fit | 33 | 55% |

**The profile**

- industry is one of: Software, Fintech (must have, weight 3)
- employees is between 50 and 500 (weight 3)
- country is one of: United States, Canada, United Kingdom (weight 2)
- tech used contains any of: Salesforce, HubSpot (weight 2)
- last funding year is at least 2022 (weight 1)
- annual revenue band is not blank (weight 1)
- tech used contains any of: Spreadsheets only (disqualifies the account)

A criterion whose value is missing counts as not met.
An account that fails a must-have is Not a fit.
Cut-offs: A from 80, B from 60, C from 40. Below 40 is Not a fit.

**Top 10 of 60**

| # | Account | Score | Tier | Criteria met | Missing fields |
|---|---|---|---|---|---|
| 1 | Yarrowgate Software | 100 | A | 6 of 6 | None |
| 2 | Marrowbrook Cloud | 92 | A | 5 of 6 | None |
| 3 | Hazelmoth Apps | 92 | A | 5 of 6 | None |
| 4 | Starlingcroft Software | 92 | A | 5 of 6 | None |
| 5 | Sorrelbank Data Systems | 92 | A | 5 of 6 | None |
| 6 | Xylograph Cloud | 92 | A | 5 of 6 | None |
| 7 | Wobblestone Software | 83 | A | 5 of 6 | None |
| 8 | Cinderpath Pay | 83 | A | 5 of 6 | None |
| 9 | Otterbourne Software | 83 | A | 5 of 6 | None |
| 10 | Kestrelwood Data Systems | 75 | B | 4 of 6 | None |

**Data coverage**

| Column | Accounts missing it |
|---|---|
| industry | 0 of 60 |
| employees | 7 of 60 (1 not a number) |
| country | 3 of 60 |
| tech used | 3 of 60 |
| last funding year | 5 of 60 |
| annual revenue band | 3 of 60 |

The score is the weighted share of your own criteria that each account met. It is not a prediction, and it is only as good as the criteria and the data.`;

test("the summary for the example is exactly this", () => {
  assert.equal(Report.buildSummary(result, context()), EXPECTED);
});

test("the summary names the other settings when they are chosen", () => {
  const other = Object.assign({}, icp, { missing: "skip", mustMode: "cap", cap: 55, tiers: { a: 90, b: 70, c: 30 } });
  const text = Report.buildSummary(Rules.scoreAll(other, table), context({ icp: other }));
  assert.match(text, /A criterion whose value is missing is left out of that account's math\./);
  assert.match(text, /An account that fails a must-have cannot score above 55\./);
  assert.match(text, /Cut-offs: A from 90, B from 70, C from 30\. Below 30 is Not a fit\./);
});

test("the summary has an AI section only when an account has an AI result, with the advisory note", () => {
  assert.doesNotMatch(EXPECTED, /AI/);
  const ai = [];
  ai[result.order[0]] = { score: 88, reason: "Strong fit. Uses a CRM.", angle: "Ask about routing." };
  const text = Report.buildSummary(result, context({ ai }));
  assert.match(text, /\*\*AI reasons for 1 account\*\*/);
  assert.match(text, /\| Yarrowgate Software \| 100 \| 88 \| Strong fit\. Uses a CRM\. \| Ask about routing\. \|/);
  assert.match(text, /The AI score is advisory\./);
  assert.match(text, /never in place of it\./);
});

test("an account with no name is called by its row in the file", () => {
  assert.equal(Report.accountName({ rows: [["", "x"], ["  ", "y"]] }, 0, 1), "Row 3");
  assert.equal(Report.accountName({ rows: [["A  B", "x"]] }, 0, 0), "A B");
  assert.equal(Report.accountName({ rows: [["A", "x"]] }, -1, 0), "Row 2");
});

test("a profile with no name and no criteria still gives a summary", () => {
  const blank = Rules.blankIcp();
  const text = Report.buildSummary(Rules.scoreAll(blank, table), context({ icp: blank, lines: [] }));
  assert.ok(text.startsWith("## ICP Account Scorer\n"));
  assert.match(text, /60 accounts scored against 0 criteria\./);
  assert.match(text, /- No criteria yet\./);
  assert.match(text, /\| No score \| 60 \| 100% \|/);
});

test("one account and one criterion are written in the singular", () => {
  const one = Object.assign(Rules.blankIcp(), { criteria: [icp.criteria[1]] });
  const small = { headers: table.headers, rows: [table.rows[0]] };
  const text = Report.buildSummary(Rules.scoreAll(one, small), context({ icp: one, table: small, lines: Rules.describeIcp(one) }));
  assert.match(text, /1 account scored against 1 criterion\./);
  assert.match(text, /\*\*Top 1 of 1\*\*/);
});

for (const [name, value, want] of [
  ["a table bar", "a|b", "a\\|b"],
  ["markup", "<img src=x onerror=alert(1)>", "&lt;img src=x onerror=alert(1)&gt;"],
  ["a Markdown link", "[x](http://bad.example)", "\\[x\\](http\\://bad.example)"],
  ["a bare address", "www.bad.example", "www\\.bad.example"],
  ["emphasis and code", "*a* _b_ `c` ~d~ #e", "\\*a\\* \\_b\\_ \\`c\\` \\~d\\~ \\#e"],
  ["a backslash", "a\\|b", "a\\\\\\|b"],
  ["line breaks", "a\n# heading\r\n| row", "a \\# heading \\| row"],
  ["an entity", "&lt;b&gt;", "&amp;lt;b&amp;gt;"],
  ["nothing", null, ""],
]) {
  test(`${name} is made safe for Markdown`, () => assert.equal(Report.escapeMarkdown(value), want));
}

test("a long value is cut in Markdown without splitting a character", () => {
  assert.equal(Report.escapeMarkdown("x".repeat(500), 10), "x".repeat(10) + "...");
  assert.equal(Report.escapeMarkdown("ab\ud83d\ude80cd", 3), "ab...");
});

test("hostile text from a file, a profile and a model is escaped everywhere in the summary", () => {
  const hostile = '=HYPERLINK("http://bad.example")<script>alert(1)</script>|[x](y)\n# big';
  const rows = [[hostile, "Software", "100", "Canada", "x", "Salesforce", "2024"]];
  const mine = Rules.normalizeIcp(Object.assign({}, icp, { name: "<b>mine</b>|x" }));
  mine.criteria[0].terms = ["Software", "<i>x</i>|y"];
  mine.criteria[1].column = "employees|<u>";
  const small = { headers: table.headers, rows };
  const out = Rules.scoreAll(mine, small);
  const text = Report.buildSummary(out, context({ icp: mine, table: small, lines: Rules.describeIcp(mine), ai: [{ score: 9, reason: "<img src=x>|a\n| b |", angle: "[go](javascript:alert(1))" }] }));
  assert.doesNotMatch(text, /<[a-z]/i);
  assert.doesNotMatch(text, /(^|[^\\])\[x\]/);
  assert.doesNotMatch(text, /http:\/\//);
  // Every table row still has the number of bars its header has.
  const bars = (line) => (line.replace(/\\\|/g, "").match(/\|/g) || []).length;
  text.split("\n").filter((line) => line.startsWith("|")).forEach((line) => assert.ok([3, 4, 6, 7].includes(bars(line)), line));
  assert.match(text.split("\n")[0], /^## ICP Account Scorer: &lt;b&gt;mine&lt;\/b&gt;\\\|x$/);
  assert.doesNotMatch(text, /^# big/m);
});

// ---- The download ----

const rows = Report.buildCsvRows(result, context());

test("the download keeps every original column and adds six score columns", () => {
  assert.deepEqual(rows[0], table.headers.concat(["ICP score", "ICP tier", "Criteria met", "Criteria not met", "Missing fields", "Notes"]));
  assert.equal(rows.length, 61);
  rows.slice(1).forEach((row, index) => {
    assert.equal(row.length, 14);
    assert.deepEqual(row.slice(0, 8), table.rows[index]);
  });
});

test("the download's rows are in the order of the file", () => {
  assert.deepEqual(rows.slice(1).map((row) => row[0]), table.rows.map((row) => row[0]));
});

test("the download's first row holds the first account's score, tier and reasons", () => {
  assert.deepEqual(rows[1].slice(8), [
    39,
    "Not a fit",
    "4 of 6: employees is between 50 and 500; country is one of: United States, Canada, United Kingdom; last funding year is at least 2022; annual revenue band is not blank",
    "industry is one of: Software, Fintech; tech used contains any of: Salesforce, HubSpot",
    "",
    "Must-have not met: industry is one of: Software, Fintech. Score lowered from 58 because a must-have was not met",
  ]);
});

test("the score is written as a number and a missing score as an empty cell", () => {
  rows.slice(1).forEach((row) => assert.equal(typeof row[8], "number"));
  const blank = Rules.blankIcp();
  const none = Report.buildCsvRows(Rules.scoreAll(blank, table), context({ icp: blank }));
  assert.equal(none[1][8], "");
  assert.equal(none[1][9], "No score");
  assert.equal(none[1][13], "No criterion could be checked");
});

test("a disqualified account says why in its notes", () => {
  const index = result.accounts.findIndex((a) => a.disqualified.length > 0);
  assert.match(rows[index + 1][13], /^Disqualified: tech used contains any of: Spreadsheets only/);
  assert.equal(rows[index + 1][8], 0);
});

test("the three AI columns are added only when an account has an AI result", () => {
  assert.equal(rows[0].includes("AI fit score"), false);
  const ai = [];
  ai[2] = { score: 71, reason: "Fits.", angle: "Ask." };
  const withAi = Report.buildCsvRows(result, context({ ai }));
  assert.deepEqual(withAi[0].slice(14), ["AI fit score", "AI reason", "AI opening angle"]);
  assert.deepEqual(withAi[3].slice(14), [71, "Fits.", "Ask."]);
  assert.deepEqual(withAi[1].slice(14), ["", "", ""]);
  withAi.forEach((row) => assert.equal(row.length, 17));
});

test("an added column never takes a name the file already has", () => {
  const mine = Csv.parse("Company,Notes,ICP score,icp tier,Notes (2),AI reason,Backtest outcome\nAlder Works,keep,old,old,old,old,Won\nBirch Labs,keep,old,old,old,old,Lost\n");
  const profile = Rules.normalizeIcp(Object.assign({}, icp, { criteria: [{ column: "Company", op: "notblank", role: "score", weight: 1, min: null, max: null, terms: [] }] }));
  const scored = Rules.scoreAll(profile, mine);
  const Backtest = require("../backtest.js");
  const backtest = Backtest.run(scored, mine, 6, ["won"], ["lost"], { tiers: Rules.TIERS, noScore: Rules.NO_SCORE });
  const rows = Report.buildCsvRows(scored, context({ icp: profile, table: mine, lines: Rules.describeIcp(profile), backtest, ai: [{ score: 70, reason: "r", angle: "a" }, null] }));
  const headers = rows[0];
  assert.deepEqual(headers.slice(0, 7), mine.headers);
  assert.deepEqual(headers.slice(7), ["ICP score (2)", "ICP tier (2)", "Criteria met", "Criteria not met", "Missing fields", "Notes (3)", "Backtest outcome (2)", "AI fit score", "AI reason (2)", "AI opening angle"]);
  const folded = headers.map((name) => name.toLowerCase());
  assert.equal(new Set(folded).size, folded.length);
  // The file's own cells are where they were, and the added ones follow.
  assert.deepEqual(rows[1].slice(0, 7), ["Alder Works", "keep", "old", "old", "old", "old", "Won"]);
  assert.equal(rows[1][7], 100);
  // Read back, the download has as many distinct names as columns.
  const back = Csv.parse(Csv.serialize(rows));
  assert.deepEqual(back.headers, headers);
});

test("a file that has none of the added names gets them unchanged", () => {
  assert.deepEqual(Report.addedHeaders(["a", "b"], ["Notes", "ICP score"]), ["a", "b", "Notes", "ICP score"]);
  assert.deepEqual(Report.addedHeaders(["notes", "Notes (2)", "NOTES (3)"], ["Notes", "Notes"]), ["notes", "Notes (2)", "NOTES (3)", "Notes (4)", "Notes (5)"]);
  assert.deepEqual(Report.addedHeaders(["__proto__", "constructor"], ["constructor", "toString"]), ["__proto__", "constructor", "constructor (2)", "toString"]);
});

// ---- The missing data report ----

const missing = Rules.missingReport(result);

test("the summary gains the missing data report: a line for each criterion, then the accounts", () => {
  const text = Report.buildSummary(result, context({ missing }));
  const section = text.slice(text.indexOf("**Missing data by criterion**"), text.indexOf(Report.DISCLAIMER));
  assert.ok(section.startsWith(`**Missing data by criterion**

15 of 60 accounts have at least one criterion that could not be checked. Each one counts as not met. A disqualifier that could not be checked does not disqualify.

| Criterion | Could not be checked | Column not mapped | Blank cell | Unreadable value |
|---|---|---|---|---|
| industry is one of: Software, Fintech | 0 of 60 | 0 | 0 | 0 |
| employees is between 50 and 500 | 7 of 60 | 0 | 6 | 1 |
| country is one of: United States, Canada, United Kingdom | 3 of 60 | 0 | 3 | 0 |
| tech used contains any of: Salesforce, HubSpot | 3 of 60 | 0 | 3 | 0 |
| last funding year is at least 2022 | 5 of 60 | 0 | 5 | 0 |
| annual revenue band is not blank | 0 of 60 | 0 | 0 | 0 |
| tech used contains any of: Spreadsheets only (disqualifier) | 3 of 60 | 0 | 3 | 0 |

**The 15 accounts with a criterion that could not be checked, best first**

| Account | Criteria not checked |
|---|---|
| Larkhollow Pay | last funding year is at least 2022 (blank cell) |
`));
  assert.match(section, /\| Rumblebee Apps \| employees is between 50 and 500 \(unreadable value\); tech used contains any of: Salesforce, HubSpot \(blank cell\); tech used contains any of: Spreadsheets only \(blank cell\) \|/);
  assert.equal(section.split("\n").filter((line) => / \((blank cell|unreadable value|column not mapped)\)/.test(line)).length, 15);
  // Without the report the summary is what it was.
  assert.equal(Report.buildSummary(result, context()), EXPECTED);
  assert.equal(text.replace(section, ""), EXPECTED);
});

test("the summary says so when missing values are left out, and when nothing is missing", () => {
  const skip = Object.assign({}, icp, { missing: "skip" });
  const scored = Rules.scoreAll(skip, table);
  assert.match(Report.buildSummary(scored, context({ icp: skip, missing: Rules.missingReport(scored) })), /could not be checked\. Each one is left out of that account's math\./);
  const full = { headers: ["company", "industry"], rows: [["Alder Works", "Software"]] };
  const mine = Object.assign({}, icp, { criteria: [icp.criteria[0]] });
  const one = Rules.scoreAll(mine, full);
  const text = Report.buildSummary(one, context({ icp: mine, table: full, lines: Rules.describeIcp(mine), missing: Rules.missingReport(one) }));
  assert.match(text, /\*\*Missing data by criterion\*\*\n\nEvery criterion could be checked for every account\.\n/);
  assert.doesNotMatch(text, /Criteria not checked/);
});

test("the summary lists at most 25 accounts in the report and says how many there are", () => {
  const many = { headers: ["company", "employees"], rows: Array.from({ length: 40 }, (unused, i) => ["Co " + i, i < 31 ? "" : "100"]) };
  const mine = Object.assign({}, icp, { criteria: [icp.criteria[1]] });
  const scored = Rules.scoreAll(mine, many);
  const text = Report.buildSummary(scored, context({ icp: mine, table: many, lines: Rules.describeIcp(mine), missing: Rules.missingReport(scored) }));
  assert.match(text, /\*\*The first 25 of 31 accounts with a criterion that could not be checked, best first\.\*\* The scored CSV lists every one\./);
  assert.equal(text.split("\n").filter((line) => /\(blank cell\) \|$/.test(line)).length, 25);
  assert.equal(Report.MISSING_TOP, 25);
  // The download still has every one of them.
  const rows = Report.buildCsvRows(scored, context({ icp: mine, table: many, missing: Rules.missingReport(scored) }));
  assert.equal(rows.slice(1).filter((row) => row[8] === "employees is between 50 and 500 (blank cell)").length, 31);
});

test("the download gains one column that names the criteria not checked for each account, and why", () => {
  const rows = Report.buildCsvRows(result, context({ missing }));
  assert.deepEqual(rows[0].slice(8), ["ICP score", "ICP tier", "Criteria met", "Criteria not met", "Missing fields", "Notes", "Criteria not checked"]);
  rows.forEach((row) => assert.equal(row.length, 15));
  assert.equal(rows.slice(1).filter((row) => row[14] !== "").length, 15);
  const line = rows.find((row) => row[0] === "Rumblebee Apps");
  assert.equal(line[14], "employees is between 50 and 500 (unreadable value); tech used contains any of: Salesforce, HubSpot (blank cell); tech used contains any of: Spreadsheets only (blank cell)");
  assert.equal(rows.find((row) => row[0] === "Yarrowgate Software")[14], "");
  // It sits after the score columns and before the backtest and AI columns.
  const Backtest = require("../backtest.js");
  const backtest = Backtest.run(result, table, 7, ["won"], ["lost"], { tiers: Rules.TIERS, noScore: Rules.NO_SCORE });
  const ai = [{ score: 70, reason: "r", angle: "a" }];
  assert.deepEqual(Report.buildCsvRows(result, context({ missing, backtest, ai }))[0].slice(14), ["Criteria not checked", "Backtest outcome", "AI fit score", "AI reason", "AI opening angle"]);
  // A file that already has a column of that name keeps its own, and the added one is numbered.
  const own = { headers: ["company", "Criteria not checked"], rows: [["Alder Works", "mine"]] };
  const mine = Object.assign({}, icp, { criteria: [icp.criteria[1]] });
  const scored = Rules.scoreAll(mine, own);
  const out = Report.buildCsvRows(scored, context({ icp: mine, table: own, missing: Rules.missingReport(scored) }));
  assert.deepEqual(out[0].slice(-1), ["Criteria not checked (2)"]);
  assert.deepEqual([out[1][1], out[1][8]], ["mine", "employees is between 50 and 500 (column not mapped)"]);
});

test("hostile text in a criterion or an account name is escaped in the report's Markdown and neutralized in its column", () => {
  const small = { headers: ["=cmd|' /C calc'!A0", "<b>|x"], rows: [["<img src=x onerror=alert(1)>|[a](http://bad.example)", ""], ["=HYPERLINK(1)", "n/a"]] };
  const mine = Object.assign({}, icp, {
    criteria: [
      { column: "<b>|x", op: "between", role: "score", weight: 1, min: 1, max: null, terms: [] },
      { column: "=gone", op: "oneof", role: "score", weight: 1, min: null, max: null, terms: ["<script>|`x`", "=1+1"] },
    ],
  });
  const scored = Rules.scoreAll(mine, small);
  const report = Rules.missingReport(scored);
  assert.deepEqual(report.criteria.map((row) => [row.nocolumn, row.blank, row.unreadable]), [[0, 1, 1], [2, 0, 0]]);
  const text = Report.buildSummary(scored, context({ icp: mine, table: small, lines: Rules.describeIcp(mine), missing: report }));
  const section = text.slice(text.indexOf("**Missing data by criterion**"), text.indexOf(Report.DISCLAIMER));
  assert.doesNotMatch(section, /<img|<script|<b>|\]\(http:|`x`/);
  const lines = section.split("\n").filter((line) => line.startsWith("|"));
  lines.slice(0, 4).forEach((line) => assert.equal(line.split(/(?<!\\)\|/).length, 7, line));
  lines.slice(4).forEach((line) => assert.equal(line.split(/(?<!\\)\|/).length, 4, line));
  const back = Csv.parse(Csv.serialize(Report.buildCsvRows(scored, context({ icp: mine, table: small, missing: report }))));
  [back.headers].concat(back.rows).forEach((row) => row.forEach((cell) => assert.doesNotMatch(cell, /^[=@\t\r]/, cell)));
  assert.match(back.rows[0][back.headers.indexOf("Criteria not checked")], /^<b>\|x is at least 1 \(blank cell\); =gone is one of: <script>\|`x`, =1\+1 \(column not mapped\)$/);
});

test("a formula in an original cell, a column name, a criterion or a model's reply is neutralized in the file", () => {
  const small = { headers: ["=cmd()", "industry"], rows: [["=HYPERLINK(\"http://bad.example\")", "@SUM(A1)"], ["+1+1", "-x"]] };
  const mine = Object.assign(Rules.blankIcp(), { criteria: [{ column: "=cmd()", op: "notblank", role: "score", weight: 1, min: null, max: null, terms: [] }, { column: "industry", op: "oneof", role: "score", weight: 1, min: null, max: null, terms: ["=evil"] }] });
  const out = Rules.scoreAll(mine, small);
  const ai = [{ score: 5, reason: "=1+1", angle: "@x" }, { score: 6, reason: "-2", angle: "+3" }];
  const text = Csv.serialize(Report.buildCsvRows(out, { table: small, ai }));
  const back = Csv.parse(text, { maxRows: 10 });
  [back.headers].concat(back.rows).forEach((row) => row.forEach((cell) => assert.doesNotMatch(cell, /^[=@\t\r]/, cell)));
  assert.equal(back.headers[0], "'=cmd()");
  assert.equal(back.rows[0][0], "'=HYPERLINK(\"http://bad.example\")");
  assert.equal(back.rows[0][1], "'@SUM(A1)");
  assert.equal(back.rows[1][0], "'+1+1");
  assert.equal(back.rows[1][1], "'-x");
  assert.equal(back.rows[0][9], "'=1+1");
  assert.equal(back.rows[0][10], "'@x");
  assert.equal(back.rows[1][10], "+3");
});

test("the report is never given a key, and writes none", () => {
  assert.equal(Report.buildSummary.length, 2);
  assert.equal(Report.buildCsvRows.length, 2);
  const withKey = context({ apiKey: "sk-test-not-a-real-key" });
  assert.doesNotMatch(Report.buildSummary(result, withKey), /sk-test/);
  assert.doesNotMatch(Csv.serialize(Report.buildCsvRows(result, withKey)), /sk-test/);
});

// ---- An "@" in a value ----

for (const [name, value, want] of [
  ["a handle", "ask @dana about it", "ask @<!-- -->dana about it"],
  ["a mail address", "dana@vellacourt.example", "dana@<!-- -->vellacourt.example"],
  ["a handle that starts with a digit", "@7even", "@<!-- -->7even"],
  ["a handle with an accented first letter", "@\u00e9mile", "@<!-- -->\u00e9mile"],
  ["a handle in another script", "@\u03a9mega", "@<!-- -->\u03a9mega"],
  ["two in a row", "@@team", "@@<!-- -->team"],
  ["a mail address scheme", "mailto:a@b.example", "mailto\\:a@<!-- -->b.example"],
  ["an @ before a space or a mark", "5 @ $10, @-x, @", "5 @ $10, @-x, @"],
  ["markup beside a handle", "<!-- x --> @a <b>", "&lt;!-- x --&gt; @<!-- -->a &lt;b&gt;"],
]) {
  test(`${name} cannot become a mention or a mail link in the Markdown`, () => assert.equal(Report.escapeMarkdown(value), want));
}

test("no @ in the Markdown summary is followed by a letter or a digit, wherever the value came from", () => {
  const rows = table.rows.map((cells) => cells.slice());
  rows[0][0] = "@dana Holdings";
  rows[1][0] = "ops@\u00e9cole.example";
  const hostile = { headers: table.headers.map((header, index) => (index === 1 ? "@" + header : header)), rows };
  const other = Rules.normalizeIcp(Object.assign({}, Sample.ICP, { name: "For @everyone at @\u03a9mega" }));
  other.criteria.forEach((criterion) => {
    if (criterion.column === table.headers[1]) criterion.column = "@" + criterion.column;
  });
  const scored = Rules.scoreAll(other, hostile);
  const ai = [{ row: 0, name: "@dana Holdings", score: 50, reason: "Ask @dana or mail ops@vellacourt.example", risk: "@here" }];
  const text = Report.buildSummary(scored, context({ icp: other, table: hostile, lines: Rules.describeIcp(other), ai }));
  assert.ok(text.includes("@<!-- -->"));
  assert.doesNotMatch(text, /@[\p{L}\p{N}]/u);
  // Nothing else in the summary is markup: with the empty comments taken out, no angle bracket is left.
  assert.doesNotMatch(text.split("<!-- -->").join(""), /<|>/);
});

test("the Markdown summary of the example, which holds no @, is unchanged by that rule", () => {
  assert.ok(!EXPECTED.includes("@"));
  assert.equal(Report.buildSummary(result, context()), EXPECTED);
});
