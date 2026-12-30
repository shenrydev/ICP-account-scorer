// Tests for the backtest: the win rate by tier and by criterion, what is
// left out, and the plain warnings about groups too small to read.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Backtest = require("../backtest.js");
const Rules = require("../rules.js");
const Csv = require("../csv.js");
const Sample = require("../sample.js");
const Report = require("../report.js");

const table = Csv.parse(Sample.TEXT);
const icp = Rules.normalizeIcp(Sample.ICP);
const result = Rules.scoreAll(icp, table);
const OPTIONS = { tiers: Rules.TIERS, noScore: Rules.NO_SCORE };
const run = (won, lost, options) => Backtest.run(result, table, 7, won, lost, Object.assign({}, OPTIONS, options));
const example = run(["won"], ["lost"]);

// A small file where every account is tier A or Not a fit, with the
// outcomes given as a string of letters: w won, l lost, o open, - blank.
function tiny(fits, outcomes) {
  const letters = { w: "Won", l: "Lost", o: "Open", "-": "" };
  const small = { headers: ["company", "fit", "outcome"], rows: outcomes.split("").map((letter, i) => ["Co " + i, fits[i] === "y" ? "yes" : fits[i] === "n" ? "no" : "", letters[letter]]) };
  const mine = Object.assign(Rules.blankIcp(), { criteria: [{ column: "fit", op: "oneof", role: "score", weight: 1, min: null, max: null, terms: ["yes"] }] });
  const scored = Rules.scoreAll(mine, small);
  return Backtest.run(scored, small, 2, ["won"], ["lost"], OPTIONS);
}

// ---- The example ----

test("the example's outcome column is found by its name, with three values and five blanks", () => {
  assert.equal(Backtest.guessColumn(table.headers), 7);
  assert.deepEqual(Backtest.listValues(table.rows, 7), {
    values: [{ folded: "lost", text: "Lost", count: 31 }, { folded: "won", text: "Won", count: 16 }, { folded: "open", text: "Open", count: 8 }],
    blank: 5,
    unlisted: 0,
    unlistedCount: 0,
  });
  assert.deepEqual(["lost", "won", "open"].map(Backtest.guessSide), ["lost", "won", "skip"]);
});

test("the example counts 47 accounts with an outcome and leaves 13 out, by name", () => {
  assert.equal(example.ok, true);
  assert.equal(example.column, "outcome");
  assert.deepEqual([example.total, example.decided, example.won, example.lost, example.blank, example.other, example.rate], [60, 47, 16, 31, 5, 8, 34]);
  assert.equal(example.decided + example.blank + example.other, example.total);
  assert.equal(example.headline, "47 of 60 accounts have an outcome: 16 won and 31 lost (34% won). Left out: 5 blank and 8 with another value.");
});

test("the example's win rate by tier is the one the README shows", () => {
  assert.deepEqual(
    example.tiers.map((t) => [t.tier, t.accounts, t.decided, t.won, t.lost, t.rate, t.small, t.note]),
    [
      ["A", 9, 8, 6, 2, 75, false, ""],
      ["B", 9, 7, 4, 3, 57, false, ""],
      ["C", 9, 7, 2, 5, 29, false, ""],
      ["Not a fit", 33, 25, 4, 21, 16, false, ""],
    ]
  );
  assert.equal(example.verdict.kind, "higher");
  assert.equal(example.verdict.text, "Tier A won 6 of 8 (75%). That is a higher win rate than B (57%), C (29%) and Not a fit (16%).");
});

test("the example's win rate by criterion is the one the README shows", () => {
  assert.deepEqual(
    example.criteria.map((row) => [row.label, row.metText, row.notMetText, row.gapText, row.missing]),
    [
      ["industry is one of: Software, Fintech", "12 of 25 (48%)", "4 of 22 (18%)", "30 points higher when met", 0],
      ["employees is between 50 and 500", "14 of 35 (40%)", "1 of 8 (13%)", "27 points higher when met", 4],
      ["country is one of: United States, Canada, United Kingdom", "12 of 28 (43%)", "3 of 16 (19%)", "24 points higher when met", 3],
      ["tech used contains any of: Salesforce, HubSpot", "12 of 26 (46%)", "4 of 20 (20%)", "26 points higher when met", 1],
      ["last funding year is at least 2022", "4 of 14 (29%)", "11 of 30 (37%)", "8 points lower when met", 3],
      ["annual revenue band is not blank", "16 of 44 (36%)", "0 of 3 (0%)", "Not compared", 0],
      ["tech used contains any of: Spreadsheets only", "1 of 3 (33%)", "15 of 43 (35%)", "Not compared", 1],
    ]
  );
  assert.equal(example.criteria[5].note, "Too small to read: 3 accounts did not meet it, fewer than 5.");
  assert.equal(example.criteria[6].note, "Too small to read: 3 accounts met it, fewer than 5. 1 account had no value and is in neither group.");
  assert.equal(example.criteria[6].role, "disqualify");
});

test("every account with an outcome is in exactly one tier and, for each criterion, in at most one group", () => {
  assert.equal(example.tiers.reduce((sum, t) => sum + t.decided, 0), example.decided);
  assert.equal(example.tiers.reduce((sum, t) => sum + t.accounts, 0), example.total);
  example.criteria.forEach((row) => {
    assert.equal(row.met.decided + row.notMet.decided + row.missing, example.decided, row.label);
    assert.equal(row.met.won + row.notMet.won <= example.won, true);
  });
});

test("each account is marked won, lost or left out, in the order of the file", () => {
  assert.equal(example.outcomes.length, 60);
  assert.deepEqual(example.outcomes.slice(0, 4), ["lost", "won", "lost", "lost"]);
  assert.equal(example.outcomes.filter((o) => o === "won").length, 16);
  assert.equal(example.outcomes.filter((o) => o === "").length, 13);
});

// ---- Which values count ----

test("counting Open as lost moves eight accounts in and changes the rates", () => {
  const other = run(["won"], ["lost", "open"]);
  assert.deepEqual([other.decided, other.won, other.lost, other.other, other.blank, other.rate], [55, 16, 39, 0, 5, 29]);
});

test("values compare without regard to capitals, spaces or punctuation", () => {
  assert.equal(Backtest.classify("  Closed-WON ", ["closed won"], ["closed lost"]), "won");
  assert.equal(Backtest.classify("closed_lost", ["closed won"], ["closed lost"]), "lost");
  assert.equal(Backtest.classify("Open", ["won"], ["lost"]), "other");
  for (const blank of ["", "   ", null, undefined, "---"]) assert.equal(Backtest.classify(blank, ["won"], ["lost"]), "blank");
});

test("a value picked as both won and lost counts as neither", () => {
  assert.equal(Backtest.classify("Won", ["won"], ["won"]), "other");
});

test("the first guess knows the common words and leaves the rest out", () => {
  assert.deepEqual(["won", "closed won", "win", "yes", "true", "customer"].map(Backtest.guessSide), Array(6).fill("won"));
  assert.deepEqual(["lost", "closed lost", "loss", "no", "false"].map(Backtest.guessSide), Array(5).fill("lost"));
  assert.deepEqual(["open", "", "wonderful", "__proto__", "constructor", "tostring"].map(Backtest.guessSide), Array(6).fill("skip"));
});

test("the outcome column is only guessed from a header that says so", () => {
  assert.equal(Backtest.guessColumn(["Company", "Deal Outcome"]), 1);
  assert.equal(Backtest.guessColumn(["Company", "Won_or_Lost"]), 1);
  assert.equal(Backtest.guessColumn(["result", "outcome"]), 1);
  assert.equal(Backtest.guessColumn(["company", "industry", "stage"]), -1);
  assert.equal(Backtest.guessColumn([]), -1);
  assert.equal(Backtest.guessColumn(null), -1);
});

test("with no value picked as won, or none as lost, nothing is counted and the page is told why", () => {
  for (const [won, lost] of [[[], ["lost"]], [["won"], []], [[], []]]) {
    const out = run(won, lost);
    assert.equal(out.ok, false);
    assert.equal(out.message, "Pick at least one value that counts as won and one that counts as lost.");
  }
});

test("a column position outside the file is refused", () => {
  for (const index of [-1, 8, 99]) assert.equal(Backtest.run(result, table, index, ["won"], ["lost"], OPTIONS).ok, false);
  assert.equal(Backtest.run(result, null, 0, ["won"], ["lost"], OPTIONS).ok, false);
});

test("picked values that are in no cell give a plain line and no comparison", () => {
  const out = run(["yes"], ["no"]);
  assert.equal(out.ok, true);
  assert.deepEqual([out.decided, out.other, out.blank, out.rate], [0, 55, 5, null]);
  assert.equal(out.verdict.kind, "none");
  assert.equal(out.verdict.text, "No account has a value that counts as won or lost, so there is nothing to check yet.");
  assert.deepEqual(out.criteria, []);
  out.tiers.forEach((t) => assert.equal(t.note, "No outcome to read."));
});

// ---- Small groups ----

test("the threshold is five accounts with an outcome, and it is stated in the note", () => {
  assert.equal(Backtest.MIN_GROUP, 5);
  assert.match(Backtest.NOTE, /A group with fewer than 5 accounts that have an outcome is marked as too small to read\./);
  assert.equal(example.note, Backtest.NOTE);
  assert.equal(example.minGroup, 5);
});

test("a tier A with four outcomes is called too small, with its count, and nothing is compared", () => {
  const out = tiny("yyyyynnnnnn", "wwwwollllll");
  assert.deepEqual([out.tiers[0].tier, out.tiers[0].accounts, out.tiers[0].decided, out.tiers[0].small], ["A", 5, 4, true]);
  assert.equal(out.tiers[0].note, "Too small to read: fewer than 5.");
  assert.equal(out.verdict.kind, "small");
  assert.equal(out.verdict.text, "Tier A has 4 accounts with an outcome. That is fewer than 5, too small to read anything into.");
});

test("exactly five outcomes is enough to compare, and four in the other tier is not", () => {
  const five = tiny("yyyyynnnnn", "wwwwllllll");
  assert.equal(five.tiers[0].small, false);
  assert.equal(five.verdict.kind, "higher");
  assert.equal(five.verdict.text, "Tier A won 4 of 5 (80%). That is a higher win rate than Not a fit (0%).");
  assert.equal(five.criteria[0].gapText, "80 points higher when met");
  const four = tiny("yyyyynnnn", "wwwwwllll");
  assert.equal(four.verdict.kind, "alone");
  assert.equal(four.verdict.text, "Tier A won 5 of 5 (100%). Too small to compare, with fewer than 5: Not a fit (4 with an outcome).");
  assert.equal(four.criteria[0].gapText, "Not compared");
  assert.equal(four.criteria[0].note, "Too small to read: 4 accounts did not meet it, fewer than 5.");
});

test("a tier A with one outcome, or none, is said in the singular and plainly", () => {
  assert.equal(tiny("ynnnnn", "wlllll").verdict.text, "Tier A has 1 account with an outcome. That is fewer than 5, too small to read anything into.");
  assert.equal(tiny("ynnnnn", "olllll").verdict.text, "Tier A has no accounts with an outcome, so there is nothing to compare.");
});

test("when tier A does not win more, the line says so and makes no excuse", () => {
  const worse = tiny("yyyyynnnnn", "wllllwwwll");
  assert.equal(worse.verdict.kind, "nothigher");
  assert.equal(worse.verdict.text, "Tier A won 1 of 5 (20%). It is not higher than Not a fit (60%).");
  assert.equal(worse.criteria[0].gapText, "40 points lower when met");
  const same = tiny("yyyyynnnnn", "wwlllwwlll");
  assert.equal(same.verdict.kind, "nothigher");
  assert.equal(same.criteria[0].gapText, "No gap");
});

test("a gap of one point is written in the singular", () => {
  assert.equal(Backtest.gapText({ gap: 1 }), "1 point higher when met");
  assert.equal(Backtest.gapText({ gap: -1 }), "1 point lower when met");
  assert.equal(Backtest.gapText({ gap: null }), "Not compared");
});

test("an account with no value for a criterion is in neither group and is counted", () => {
  const out = tiny("yyyyy-nnnnn", "wwwwwwlllll");
  assert.equal(out.criteria[0].missing, 1);
  assert.equal(out.criteria[0].met.decided + out.criteria[0].notMet.decided, 10);
  assert.match(out.criteria[0].note, /1 account had no value and is in neither group\./);
});

test("the text never claims a gap is significant, proven or caused by the profile", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "backtest.js"), "utf8");
  const words = source.match(/"(?:[^"\\]|\\.)*"/g).join(" ");
  assert.doesNotMatch(words, /significan|confiden|p-value|statistic|predict|guarantee|proves|will win|likely to/i);
  assert.match(Backtest.NOTE, /a gap is not proof that the profile caused it\./);
});

test("accounts with no score get their own line only when there are some", () => {
  assert.equal(example.tiers.some((t) => t.tier === Rules.NO_SCORE), false);
  const skip = Object.assign(Rules.blankIcp(), { missing: "skip", criteria: [{ column: "employees", op: "between", role: "score", weight: 1, min: 50, max: 500, terms: [] }] });
  const out = Backtest.run(Rules.scoreAll(skip, table), table, 7, ["won"], ["lost"], OPTIONS);
  const line = out.tiers[out.tiers.length - 1];
  assert.equal(line.tier, "No score");
  assert.equal(line.accounts, 7);
  assert.doesNotMatch(out.verdict.text, /No score/);
});

test("a criterion on the outcome column itself is flagged as circular", () => {
  assert.equal(example.warning, "");
  const out = run(["won"], ["lost"], { circular: true });
  assert.equal(out.warning, Backtest.CIRCULAR);
  assert.match(out.warning, /says nothing new/);
});

// ---- Odd and hostile columns ----

test("a column with more than twenty values lists the twenty most common and counts the rest", () => {
  const rows = [];
  for (let i = 0; i < 30; i++) for (let n = 0; n <= (i < 3 ? 2 : 0); n++) rows.push(["v" + i]);
  rows.push([""]);
  const listed = Backtest.listValues(rows, 0);
  assert.equal(listed.values.length, Backtest.MAX_VALUES);
  assert.deepEqual(listed.values.slice(0, 3).map((v) => [v.text, v.count]), [["v0", 3], ["v1", 3], ["v2", 3]]);
  assert.deepEqual([listed.unlisted, listed.unlistedCount, listed.blank], [10, 10, 1]);
});

test("values named like parts of an object are counted as ordinary text", () => {
  const rows = [["__proto__"], ["constructor"], ["__proto__"], ["toString"], ["hasOwnProperty"]];
  const listed = Backtest.listValues(rows, 0);
  assert.deepEqual(listed.values.map((v) => [v.folded, v.count]), [["proto", 2], ["constructor", 1], ["tostring", 1], ["hasownproperty", 1]]);
  assert.equal(Backtest.classify("__proto__", ["proto"], ["constructor"]), "won");
  assert.equal({}.polluted, undefined);
});

test("a very long value is cut, and a row shorter than the header counts as blank", () => {
  const listed = Backtest.listValues([["x".repeat(5000)], []], 0);
  assert.equal(listed.values[0].text.length, 120);
  assert.equal(listed.values[0].folded.length, 120);
  assert.equal(listed.blank, 1);
});

// ---- The summary and the download ----

const context = (over) => Object.assign({ icp, table, nameIndex: 0, lines: Rules.describeIcp(icp), tiers: Rules.TIERS, noScore: Rules.NO_SCORE, ai: [] }, over);

const SECTION = `**Backtest against the column outcome**

47 of 60 accounts have an outcome: 16 won and 31 lost (34% won). Left out: 5 blank and 8 with another value.

| Tier | Accounts | With an outcome | Won | Lost | Win rate | Note |
|---|---|---|---|---|---|---|
| A | 9 | 8 | 6 | 2 | 75% |  |
| B | 9 | 7 | 4 | 3 | 57% |  |
| C | 9 | 7 | 2 | 5 | 29% |  |
| Not a fit | 33 | 25 | 4 | 21 | 16% |  |

Tier A won 6 of 8 (75%). That is a higher win rate than B (57%), C (29%) and Not a fit (16%).

| Criterion | Won when met | Won when not met | Gap | Note |
|---|---|---|---|---|
| industry is one of: Software, Fintech | 12 of 25 (48%) | 4 of 22 (18%) | 30 points higher when met |  |
| employees is between 50 and 500 | 14 of 35 (40%) | 1 of 8 (13%) | 27 points higher when met | 4 accounts had no value and are in neither group. |
| country is one of: United States, Canada, United Kingdom | 12 of 28 (43%) | 3 of 16 (19%) | 24 points higher when met | 3 accounts had no value and are in neither group. |
| tech used contains any of: Salesforce, HubSpot | 12 of 26 (46%) | 4 of 20 (20%) | 26 points higher when met | 1 account had no value and is in neither group. |
| last funding year is at least 2022 | 4 of 14 (29%) | 11 of 30 (37%) | 8 points lower when met | 3 accounts had no value and are in neither group. |
| annual revenue band is not blank | 16 of 44 (36%) | 0 of 3 (0%) | Not compared | Too small to read: 3 accounts did not meet it, fewer than 5. |
| tech used contains any of: Spreadsheets only (disqualifier) | 1 of 3 (33%) | 15 of 43 (35%) | Not compared | Too small to read: 3 accounts met it, fewer than 5. 1 account had no value and is in neither group. |

This counts what happened in this file and nothing more. A group with fewer than 5 accounts that have an outcome is marked as too small to read. A larger group can still move a lot with one or two accounts, and a gap is not proof that the profile caused it.
`;

test("the summary holds the backtest, exactly this, between the coverage and the closing line", () => {
  const text = Report.buildSummary(result, context({ backtest: example }));
  const without = Report.buildSummary(result, context());
  assert.ok(text.includes(SECTION));
  assert.equal(text.replace(SECTION + "\n", ""), without);
  assert.ok(text.indexOf("**Data coverage**") < text.indexOf("**Backtest"));
  assert.ok(text.endsWith(Report.DISCLAIMER));
});

test("the summary has no backtest when none is on, or when there is nothing to count", () => {
  for (const backtest of [undefined, null, run([], ["lost"])]) {
    assert.doesNotMatch(Report.buildSummary(result, context({ backtest })), /Backtest/);
    assert.equal(Report.buildCsvRows(result, context({ backtest }))[0].includes("Backtest outcome"), false);
  }
});

test("the download gains one column that says what each outcome counted as", () => {
  const rows = Report.buildCsvRows(result, context({ backtest: example }));
  assert.deepEqual(rows[0].slice(8), ["ICP score", "ICP tier", "Criteria met", "Criteria not met", "Missing fields", "Notes", "Backtest outcome"]);
  rows.forEach((row) => assert.equal(row.length, 15));
  assert.deepEqual(rows.slice(1, 5).map((row) => row[14]), ["Lost", "Won", "Lost", "Lost"]);
  assert.equal(rows.slice(1).filter((row) => row[14] === "Left out").length, 13);
  assert.equal(rows.slice(1).filter((row) => row[14] === "Won").length, 16);
});

test("with AI results too, the backtest column sits before the three AI columns", () => {
  const ai = [];
  ai[1] = { score: 71, reason: "Fits.", angle: "Ask." };
  const rows = Report.buildCsvRows(result, context({ backtest: example, ai }));
  assert.deepEqual(rows[0].slice(14), ["Backtest outcome", "AI fit score", "AI reason", "AI opening angle"]);
  assert.deepEqual(rows[2].slice(14), ["Won", 71, "Fits.", "Ask."]);
});

test("a hostile column name or criterion is escaped in the summary's backtest and neutralized in the file", () => {
  const small = {
    headers: ["company", "=fit|<b>", "<img src=x onerror=alert(1)>|[x](http://bad.example)"],
    rows: ["Won", "Won", "Won", "Won", "Won", "Lost", "Lost", "Lost", "Lost", "Lost", "=cmd|' /C calc'!A0"].map((o, i) => ["Co " + i, i < 5 ? "yes" : "no", o]),
  };
  const mine = Object.assign(Rules.blankIcp(), { criteria: [{ column: "=fit|<b>", op: "oneof", role: "score", weight: 1, min: null, max: null, terms: ["yes", "<script>|x"] }] });
  const scored = Rules.scoreAll(mine, small);
  const out = Backtest.run(scored, small, 2, ["won"], ["lost"], OPTIONS);
  assert.deepEqual([out.decided, out.other], [10, 1]);
  const text = Report.buildSummary(scored, context({ icp: mine, table: small, lines: Rules.describeIcp(mine), backtest: out }));
  const section = text.slice(text.indexOf("**Backtest"));
  assert.doesNotMatch(section, /<img|<script|<b>|\]\(http:/);
  assert.match(section, /\*\*Backtest against the column &lt;img src=x onerror=alert\(1\)&gt;\\\|\\\[x\\\]\(http\\:\/\/bad\.example\)\*\*/);
  section.split("\n").filter((line) => line.startsWith("| =fit") || line.startsWith("| \\=")).forEach((line) => assert.equal(line.split(/(?<!\\)\|/).length, 7, line));
  const back = Csv.parse(Csv.serialize(Report.buildCsvRows(scored, context({ icp: mine, table: small, backtest: out }))));
  [back.headers].concat(back.rows).forEach((row) => row.forEach((cell) => assert.doesNotMatch(cell, /^[=@\t\r]/, cell)));
  assert.equal(back.rows[10][back.headers.indexOf("Backtest outcome")], "Left out");
});

test("the backtest file touches no page and sends nothing", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "backtest.js"), "utf8");
  assert.doesNotMatch(source, /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|XMLHttpRequest|WebSocket|sendBeacon|localStorage|\beval\b/);
  assert.equal(Backtest.run.length, 6);
});

// ---- Suggested weights ----

const weightsOf = (profile) => profile.criteria.map((criterion) => criterion.weight);
const suggest = (backtest, weights, circular) => Backtest.suggestWeights(backtest, weights, { circular: circular || [] });

// A file with one criterion for each letter column. `groups` is a list of
// [cells, outcome, count]: `count` accounts with those cells and that outcome.
function built(columns, groups, weights) {
  const rows = [];
  groups.forEach(([cells, outcome, count]) => {
    for (let i = 0; i < count; i++) rows.push(["Co " + rows.length].concat(cells.split("").map((c) => (c === "y" ? "yes" : c === "n" ? "no" : ""))).concat([outcome]));
  });
  const small = { headers: ["company"].concat(columns).concat(["outcome"]), rows };
  const mine = Object.assign(Rules.blankIcp(), {
    criteria: columns.map((column, i) => ({ column, op: "oneof", role: "score", weight: weights ? weights[i] : 1, min: null, max: null, terms: ["yes"] })),
  });
  const scored = Rules.scoreAll(mine, small);
  return { backtest: Backtest.run(scored, small, columns.length + 1, ["won"], ["lost"], OPTIONS), icp: mine };
}

test("the example's suggestion: each gap, the arithmetic, and the weight it leads to", () => {
  const out = suggest(example, weightsOf(icp));
  assert.equal(out.ok, true);
  assert.deepEqual([out.decided, out.won, out.lost, out.top, out.scale, out.smallest, out.changes], [47, 16, 31, 29.8, 3, 8, 4]);
  assert.deepEqual(
    out.rows.map((row) => [row.index, row.kind, row.current, row.gap, row.suggested, row.changed, row.math]),
    [
      [0, "compared", 3, 29.8, 3, false, "48% - 18.2% = 29.8. 29.8 / 29.8 x 3 = 3"],
      [1, "compared", 3, 27.5, 2.8, true, "40% - 12.5% = 27.5. 27.5 / 29.8 x 3 = 2.8"],
      [2, "compared", 2, 24.1, 2.4, true, "42.9% - 18.8% = 24.1. 24.1 / 29.8 x 3 = 2.4"],
      [3, "compared", 2, 26.2, 2.6, true, "46.2% - 20% = 26.2. 26.2 / 29.8 x 3 = 2.6"],
      [4, "compared", 1, -8.1, 0, true, "28.6% - 36.7% = -8.1. Not above 0, so 0"],
      [5, "kept", 1, null, 1, false, ""],
    ]
  );
  assert.equal(out.rows[5].note, "Kept. Too small to read: 3 accounts did not meet it, fewer than 5.");
  assert.deepEqual([out.rows[0].counts, out.rows[5].counts], ["Won 12 of 25 when met and 4 of 22 when not met", "Won 16 of 44 when met and 0 of 3 when not met"]);
  // The disqualifier has no weight and is not listed.
  assert.ok(out.rows.every((row) => row.role !== "disqualify"));
  assert.equal(out.rule, Backtest.SUGGEST_RULE);
});

test("the arithmetic on show is the arithmetic done: each line works out to the weight beside it", () => {
  const out = suggest(example, weightsOf(icp));
  out.rows.filter((row) => row.kind === "compared").forEach((row) => {
    const gap = row.math.match(/^([\d.]+)% - ([\d.]+)% = (-?[\d.]+)\./);
    assert.equal(Number(gap[3]), row.gap);
    // The two rates are shown to one decimal, so their difference is within a rounding of the gap.
    assert.ok(Math.abs(Number(gap[1]) - Number(gap[2]) - row.gap) <= 0.11, row.math);
    const scale = row.math.match(/\. (-?[\d.]+) \/ ([\d.]+) x ([\d.]+) = ([\d.]+)$/);
    if (row.gap <= 0) return assert.equal(row.suggested, 0);
    assert.equal(Math.round((Number(scale[1]) / Number(scale[2])) * Number(scale[3]) * 10) / 10, row.suggested);
    assert.equal(Number(scale[4]), row.suggested);
  });
});

test("the warning states the counts, says fitting to the same accounts flatters the result, and names the smallest group", () => {
  const out = suggest(example, weightsOf(icp));
  assert.equal(
    out.warning,
    "Read this first. These weights come from the same 47 accounts the backtest counts (16 won and 31 lost). Fitting weights to accounts and then testing on those same accounts flatters the result: " +
      "the backtest will look better with them, whether or not they hold up on accounts that were not used. The smallest group compared has 8 accounts, where one account moves its win rate by about 13 points. " +
      "Small groups like that can turn a gap around. Nothing changes unless you press the button."
  );
  assert.doesNotMatch(out.warning + out.rule, /significant|proven|proves|predict|guarantee|optimal|best weights/i);
});

test("a suggestion is refused under 30 accounts with an outcome, or under 5 won or 5 lost, with the counts stated", () => {
  assert.deepEqual([Backtest.SUGGEST_MIN, Backtest.SUGGEST_MIN_SIDE], [30, 5]);
  // 29 with an outcome.
  let out = suggest(built(["a"], [["y", "Won", 10], ["n", "Lost", 19]]).backtest, [1]);
  assert.deepEqual(out, {
    ok: false,
    message: "No weights are suggested from this file. A suggestion needs at least 30 accounts with an outcome, with at least 5 won and 5 lost. This file has 29 with an outcome: 10 won and 19 lost.",
  });
  // 30 with an outcome is enough.
  assert.equal(suggest(built(["a"], [["y", "Won", 10], ["n", "Lost", 20]]).backtest, [1]).ok, true);
  // Plenty of accounts, but only 4 won, then only 4 lost.
  out = suggest(built(["a"], [["y", "Won", 4], ["y", "Lost", 20], ["n", "Lost", 20]]).backtest, [1]);
  assert.match(out.message, /This file has 44 with an outcome: 4 won and 40 lost\.$/);
  out = suggest(built(["a"], [["y", "Won", 20], ["n", "Won", 20], ["n", "Lost", 4]]).backtest, [1]);
  assert.match(out.message, /This file has 44 with an outcome: 40 won and 4 lost\.$/);
  // Accounts with no outcome do not count toward the minimum.
  out = suggest(built(["a"], [["y", "Won", 10], ["n", "Lost", 10], ["y", "Open", 50], ["n", "", 50]]).backtest, [1]);
  assert.match(out.message, /This file has 20 with an outcome: 10 won and 10 lost\.$/);
});

test("nothing is suggested without a backtest, without weights, or when nothing can be compared", () => {
  assert.deepEqual(suggest(null, [1]), { ok: false, message: "Run a backtest first." });
  assert.deepEqual(suggest(run([], ["lost"]), weightsOf(icp)), { ok: false, message: "Run a backtest first." });
  assert.deepEqual(suggest(example, "3,3,2"), { ok: false, message: "Run a backtest first." });
  // Every account met the one criterion, so the other side is empty.
  const oneSided = suggest(built(["a"], [["y", "Won", 20], ["y", "Lost", 20]]).backtest, [1]);
  assert.equal(oneSided.ok, false);
  assert.match(oneSided.message, /^No weights are suggested\. No criterion has at least 5 accounts with an outcome on both sides, met and not met\. This file has 40 with an outcome: 20 won and 20 lost\.$/);
  // The criterion goes with losing, so there is no gap above 0 to scale by.
  const backwards = suggest(built(["a"], [["y", "Lost", 20], ["n", "Won", 20]]).backtest, [1]);
  assert.equal(backwards.ok, false);
  assert.match(backwards.message, /^No weights are suggested\. No criterion that can be compared had a higher win rate when met than when not met\./);
  // The same when the gap is exactly 0.
  assert.equal(suggest(built(["a"], [["y", "Won", 10], ["y", "Lost", 10], ["n", "Won", 10], ["n", "Lost", 10]]).backtest, [1]).ok, false);
});

test("the largest gap takes the largest weight in use, and the others follow in proportion", () => {
  // a: 100% met against 0% not met. b: 75% against 25%. c: no gap. d: backwards.
  const { backtest } = built(["a", "b", "c", "d"], [
    ["yyyn", "Won", 8], ["yynn", "Won", 7], ["ynyn", "Won", 2], ["ynnn", "Won", 3],
    ["nyyy", "Lost", 2], ["nyny", "Lost", 3], ["nnyy", "Lost", 8], ["nnny", "Lost", 7],
  ]);
  const out = suggest(backtest, [2, 8, 4, 6]);
  assert.equal(out.ok, true);
  assert.deepEqual([out.top, out.scale], [100, 8]);
  assert.deepEqual(out.rows.map((row) => [row.gap, row.suggested, row.changed]), [[100, 8, true], [50, 4, true], [0, 0, true], [-100, 0, true]]);
  assert.equal(out.changes, 4);
  // Suggesting again from the suggested weights changes nothing more.
  const again = suggest(backtest, out.rows.map((row) => row.suggested));
  assert.equal(again.changes, 0);
  assert.deepEqual(again.rows.map((row) => row.suggested), [8, 4, 0, 0]);
});

test("when every weight in use is 0 the scale is 1, and a weight never leaves the range 0 to 100", () => {
  const { backtest } = built(["a", "b"], [["yy", "Won", 15], ["yn", "Won", 5], ["ny", "Lost", 5], ["nn", "Lost", 15]]);
  assert.deepEqual(suggest(backtest, [0, 0]).rows.map((row) => row.suggested), [1, 0.5]);
  assert.deepEqual(suggest(backtest, [100, 100]).rows.map((row) => row.suggested), [100, 50]);
  for (const weights of [[0.1, 100], [33.3, 7], [100, 0], [1, 1]]) {
    suggest(backtest, weights).rows.forEach((row) => {
      assert.ok(row.suggested >= 0 && row.suggested <= 100, String(row.suggested));
      assert.equal(Math.round(row.suggested * 10) / 10, row.suggested);
      assert.notEqual(Rules.normalizeCriterion({ column: "a", op: "notblank", role: "score", weight: row.suggested, min: null, max: null, terms: [] }), null);
    });
  }
});

test("a criterion with a small group keeps its weight and does not set the scale", () => {
  // b is met by 4 accounts only. Its weight of 50 must not become the scale.
  const { backtest } = built(["a", "b"], [["yn", "Won", 15], ["yy", "Won", 4], ["nn", "Lost", 20]]);
  const out = suggest(backtest, [2, 50]);
  assert.equal(out.scale, 2);
  assert.deepEqual(out.rows.map((row) => [row.kind, row.suggested, row.changed]), [["compared", 2, false], ["kept", 50, false]]);
  assert.equal(out.rows[1].note, "Kept. Too small to read: 4 accounts met it, fewer than 5.");
  assert.equal(out.changes, 0);
});

test("a criterion that checks the outcome column keeps its weight and is not compared", () => {
  const out = suggest(example, weightsOf(icp), [0]);
  assert.deepEqual([out.rows[0].kind, out.rows[0].suggested, out.rows[0].note], ["kept", 3, "Kept. It checks the outcome column itself, so its gap says nothing."]);
  // The next largest gap now leads.
  assert.equal(out.top, 27.5);
  assert.equal(out.rows[1].suggested, 3);
});

test("a must-have is weighed like any scored criterion, and a disqualifier is left out", () => {
  const out = suggest(example, weightsOf(icp));
  assert.deepEqual(out.rows.map((row) => row.role), ["must", "score", "score", "score", "score", "score"]);
  assert.equal(example.criteria.length, 7);
});

test("weights that are not plain numbers in range are not read, and nothing odd comes back", () => {
  for (const weights of [[], [NaN, Infinity, -1, "3", null, undefined, {}], [{ valueOf: () => 5 }, [1], true]]) {
    const out = suggest(example, weights);
    assert.equal(out.ok, false, JSON.stringify(weights));
    assert.equal(typeof out.message, "string");
  }
  // Only the criteria whose weight is a real number take part.
  const some = suggest(example, [3, "3", 2, NaN, 1, 1, 9]);
  assert.deepEqual(some.rows.map((row) => row.index), [0, 2, 4, 5]);
  some.rows.forEach((row) => assert.equal(typeof row.suggested, "number"));
});

test("the suggestion does not change the backtest or the weights it was given", () => {
  const before = JSON.stringify(example);
  const weights = weightsOf(icp);
  suggest(example, weights);
  assert.equal(JSON.stringify(example), before);
  assert.deepEqual(weights, [3, 3, 2, 2, 1, 1, 0]);
});

// What the example's backtest shows once the suggested weights are in use.
// Before: A 6 of 8, B 4 of 7, C 2 of 7, Not a fit 4 of 25.
const AFTER_TIERS = [["A", 9, 7, 9, 78], ["B", 7, 3, 5, 60], ["C", 10, 2, 8, 25], ["Not a fit", 34, 4, 25, 16]];

test("accepting the example's suggestion and running the backtest again gives these tiers", () => {
  const out = suggest(example, weightsOf(icp));
  const fitted = Rules.normalizeIcp(Sample.ICP);
  out.rows.forEach((row) => (fitted.criteria[row.index].weight = row.suggested));
  const rescored = Rules.scoreAll(fitted, table);
  const after = Backtest.run(rescored, table, 7, ["won"], ["lost"], OPTIONS);
  assert.deepEqual(after.tiers.map((entry) => [entry.tier, entry.accounts, entry.won, entry.decided, entry.rate]), AFTER_TIERS);
  // The same accounts and the same outcomes: only the tiers moved.
  assert.deepEqual([after.decided, after.won, after.lost], [47, 16, 31]);
  assert.equal(suggest(after, weightsOf(fitted)).changes, 0);
});

test("the suggestion is worked out in the backtest file, with no page, no request and no model", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "backtest.js"), "utf8");
  assert.doesNotMatch(source, /\bfetch\b|XMLHttpRequest|WebSocket|sendBeacon|\bdocument\b|\bwindow\b|Math\.random|Date\b/);
  assert.equal(Backtest.suggestWeights.length, 3);
});
