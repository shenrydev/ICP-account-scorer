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

// ---- The holdout check ----

const WEIGHTS = icp.criteria.map((criterion) => criterion.weight);
const rescore = (weights) => Rules.scoreAll(Rules.withWeights(icp, weights), table);
const hold = (over) =>
  Backtest.holdout(Object.assign({ result, table, index: 7, won: ["won"], lost: ["lost"], options: Object.assign({ circular: false }, OPTIONS), weights: WEIGHTS, circular: [], share: 30, seed: 1, rescore }, over));

// A larger made-up file: `count` accounts, two criteria, outcomes that lean
// toward the accounts that meet the first one. Nothing in it is random.
function bigFile(count) {
  const rows = [];
  for (let i = 0; i < count; i++) {
    const a = i % 2 === 0;
    const b = i % 3 === 0;
    const won = a ? i % 4 !== 1 && i % 5 !== 0 : i % 7 === 0;
    rows.push(["Co " + i, a ? "yes" : "no", b ? "yes" : "no", won ? "Won" : "Lost"]);
  }
  const big = { headers: ["company", "a", "b", "outcome"], rows };
  const mine = Object.assign(Rules.blankIcp(), {
    criteria: [
      { column: "a", op: "oneof", role: "score", weight: 1, min: null, max: null, terms: ["yes"] },
      { column: "b", op: "oneof", role: "score", weight: 3, min: null, max: null, terms: ["yes"] },
    ],
  });
  const scored = Rules.scoreAll(mine, big);
  return {
    result: scored, table: big, index: 3, won: ["won"], lost: ["lost"], options: Object.assign({ circular: false }, OPTIONS), weights: [1, 3], circular: [], share: 30, seed: 1,
    rescore: (weights) => Rules.scoreAll(Rules.withWeights(mine, weights), big),
  };
}

test("a split puts every account with an outcome in exactly one part, and the rest in neither", () => {
  const out = Backtest.split(example.outcomes, 30, 1);
  assert.equal(out.parts.length, 60);
  out.parts.forEach((part, row) => assert.equal(part === "", example.outcomes[row] === "", "row " + row));
  assert.deepEqual(out.fit, { won: 11, lost: 22, decided: 33 });
  assert.deepEqual(out.test, { won: 5, lost: 9, decided: 14 });
  assert.equal(out.parts.filter((part) => part === "fit").length, 33);
  assert.equal(out.parts.filter((part) => part === "test").length, 14);
});

test("the same outcomes, share and seed always give the same split, and another seed gives another", () => {
  const first = Backtest.split(example.outcomes, 30, 1);
  for (let i = 0; i < 5; i++) assert.deepEqual(Backtest.split(example.outcomes.slice(), 30, 1), first);
  assert.notDeepEqual(Backtest.split(example.outcomes, 30, 2).parts, first.parts);
  // The seed changes which accounts, never how many.
  for (const seed of [0, 2, 3, 77, 999999]) {
    const other = Backtest.split(example.outcomes, 30, seed);
    assert.deepEqual([other.fit, other.test], [first.fit, first.test]);
  }
  // This exact split is pinned, so a change to the rule cannot pass unseen.
  // f is the fit part, t the test part, and - an account with no outcome, in the order of the file.
  assert.equal(first.parts.map((part) => (part === "" ? "-" : part[0])).join(""), "tfffffft-tfftffftt-fff-f-fffftf-ttff--fff--ftt--tfftftff-ff-");
});

test("the share is taken from the won and the lost apart, each rounded to the nearest account", () => {
  for (const share of [10, 20, 25, 33, 40, 50]) {
    const out = Backtest.split(example.outcomes, share, 5);
    assert.equal(out.test.won, Math.round((16 * share) / 100));
    assert.equal(out.test.lost, Math.round((31 * share) / 100));
    assert.equal(out.fit.won + out.test.won, 16);
    assert.equal(out.fit.lost + out.test.lost, 31);
  }
  assert.deepEqual(Backtest.split([], 30, 1), { parts: [], fit: { won: 0, lost: 0, decided: 0 }, test: { won: 0, lost: 0, decided: 0 } });
  assert.deepEqual(Backtest.split(["", "won", ""], 50, 1).parts.filter(Boolean).length, 1);
});

test("the split has nothing random in it: no clock and no random call", () => {
  const code = fs.readFileSync(path.join(__dirname, "..", "backtest.js"), "utf8");
  assert.doesNotMatch(code, /Math\.random|\bDate\b|performance\.now|crypto/);
  assert.match(code, /function generator\(seed\)/);
});

test("the share and the seed must be whole numbers in range, typed or not", () => {
  assert.deepEqual(["30", " 10 ", 50, "50"].map(Backtest.cleanShare), [30, 10, 50, 50]);
  for (const bad of ["", "9", "51", "30.5", "-30", "3e1", "0x1e", "thirty", null, undefined, NaN, Infinity, {}, [], "__proto__", "30; drop", "9".repeat(20)]) assert.equal(Backtest.cleanShare(bad), null, String(bad));
  assert.deepEqual(["0", "1", 999999, " 42 "].map(Backtest.cleanSeed), [0, 1, 999999, 42]);
  for (const bad of ["", "-1", "1000000", "1.5", "abc", null, undefined, NaN, "1e3", "<b>1</b>"]) assert.equal(Backtest.cleanSeed(bad), null, String(bad));
  const badShare = hold({ share: "9" });
  assert.deepEqual([badShare.ok, badShare.invalid, badShare.message], [false, true, "The share held back must be a whole number from 10 to 50."]);
  const badSeed = hold({ seed: "<script>" });
  assert.deepEqual([badSeed.ok, badSeed.invalid, badSeed.message], [false, true, "The seed must be a whole number from 0 to 999999."]);
});

test("the example's holdout check at the default share and seed gives these parts, weights and tiers", () => {
  const out = hold();
  assert.equal(out.ok, true);
  assert.equal(out.splitText, "With 30% held back and seed 1, the fit part is 33 accounts (11 won and 22 lost) and the test part is 14 accounts (5 won and 9 lost).");
  assert.deepEqual(out.weights.map((row) => [row.current, row.all, row.suggested, row.kind]), [
    [3, 3, 3, "compared"], [3, 2.8, 1.5, "compared"], [2, 2.4, 2.9, "compared"], [2, 2.6, 1.4, "compared"], [1, 0, 0, "compared"], [1, 1, 1, "kept"],
  ]);
  assert.equal(out.weights[1].math, "Won 9 of 24 when met and 1 of 6 when not met. 37.5% - 16.7% = 20.8. 20.8 / 40.4 x 3 = 1.5.");
  assert.deepEqual(out.tiers.map((row) => [row.tier, row.testNow, row.testFitted, row.allNow, row.allFitted]), [
    ["A", "2 of 4 (50%), too small to read", "2 of 3 (67%), too small to read", "6 of 8 (75%)", "7 of 9 (78%)"],
    ["B", "None", "0 of 3 (0%), too small to read", "4 of 7 (57%)", "3 of 5 (60%)"],
    ["C", "1 of 3 (33%), too small to read", "1 of 1 (100%), too small to read", "2 of 7 (29%)", "2 of 8 (25%)"],
    ["Not a fit", "2 of 7 (29%)", "2 of 7 (29%)", "4 of 25 (16%)", "4 of 25 (16%)"],
  ]);
  assert.equal(out.changes, 4);
});

test("when tier A in the test part is under the floor, the check says it shows nothing either way, and still gives the same-accounts figure", () => {
  const out = hold();
  assert.equal(
    out.verdict,
    "In the test part, tier A has 4 accounts with an outcome with the weights in use and 3 with the fitted weights. A group under 5 is too small to read, so this split says nothing either way about tier A. " +
      "The same-accounts figure, for comparison: with weights fitted on all 47 accounts and counted on those same accounts, tier A goes from 6 of 8 (75%) to 7 of 9 (78%). That figure is flattered by the fitting. The test part's is not."
  );
});

test("the weights of the holdout come from the fit part alone", () => {
  const out = hold();
  const mask = out.parts.map((part) => part === "fit");
  const fitOnly = Backtest.run(result, table, 7, ["won"], ["lost"], Object.assign({ rows: mask }, OPTIONS));
  assert.equal(fitOnly.decided, 33);
  const alone = Backtest.suggestWeights(fitOnly, WEIGHTS, { circular: [] });
  assert.deepEqual(out.rows.map((row) => row.suggested), alone.rows.map((row) => row.suggested));
  // The same weights come out of a file that holds the fit part's rows and no others.
  const kept = { headers: table.headers, rows: table.rows.filter((cells, row) => mask[row]) };
  const small = Backtest.suggestWeights(Backtest.run(Rules.scoreAll(icp, kept), kept, 7, ["won"], ["lost"], OPTIONS), WEIGHTS, { circular: [] });
  assert.deepEqual(out.rows.map((row) => row.suggested), small.rows.map((row) => row.suggested));
  // Turning every test account's outcome around changes no fitted weight.
  const turned = { headers: table.headers, rows: table.rows.map((cells, row) => (out.parts[row] === "test" ? cells.slice(0, 7).concat([cells[7] === "Won" ? "Lost" : "Won"]) : cells)) };
  const again = Backtest.suggestWeights(Backtest.run(Rules.scoreAll(icp, turned), turned, 7, ["won"], ["lost"], Object.assign({ rows: mask }, OPTIONS)), WEIGHTS, { circular: [] });
  assert.deepEqual(again.rows.map((row) => row.suggested), out.rows.map((row) => row.suggested));
});

test("the test part's counts are the counts of a file that holds the test part's rows and no others", () => {
  const out = hold();
  const mask = out.parts.map((part) => part === "test");
  const kept = { headers: table.headers, rows: table.rows.filter((cells, row) => mask[row]) };
  const fitted = Rules.withWeights(icp, WEIGHTS.map((weight, index) => { const row = out.rows.find((entry) => entry.index === index); return row ? row.suggested : weight; }));
  const now = Backtest.run(Rules.scoreAll(icp, kept), kept, 7, ["won"], ["lost"], OPTIONS);
  const after = Backtest.run(Rules.scoreAll(fitted, kept), kept, 7, ["won"], ["lost"], OPTIONS);
  out.tiers.forEach((row, at) => {
    assert.deepEqual([row.groups[0].won, row.groups[0].decided], [now.tiers[at].won, now.tiers[at].decided]);
    assert.deepEqual([row.groups[1].won, row.groups[1].decided], [after.tiers[at].won, after.tiers[at].decided]);
  });
  assert.equal(now.decided, 14);
});

test("a run limited to some rows counts those rows and no others, and a run with no limit is unchanged", () => {
  const all = table.rows.map(() => true);
  assert.deepEqual(run(["won"], ["lost"], { rows: all }), example);
  const none = run(["won"], ["lost"], { rows: table.rows.map(() => false) });
  assert.deepEqual([none.total, none.decided, none.blank, none.other], [0, 0, 0, 0]);
  const half = run(["won"], ["lost"], { rows: table.rows.map((cells, row) => row < 30) });
  assert.equal(half.total, 30);
  assert.equal(half.tiers.reduce((sum, entry) => sum + entry.accounts, 0), 30);
  assert.equal(half.outcomes.length, 60);
  half.outcomes.slice(30).forEach((outcome) => assert.equal(outcome, ""));
  // Anything but true leaves a row out.
  assert.equal(run(["won"], ["lost"], { rows: table.rows.map(() => 1) }).total, 0);
  assert.equal(run(["won"], ["lost"], { rows: "all" }).total, 60);
});

test("the check is refused when the test part is too small, with the floors and the counts stated", () => {
  const out = hold({ share: 10 });
  assert.equal(out.ok, false);
  assert.equal(out.invalid, undefined);
  assert.equal(
    out.message,
    "No holdout check on this file. The fit part needs at least 30 accounts with an outcome, with at least 5 won and 5 lost. The test part needs at least 10, with at least 5 won and 5 lost. " +
      "With 10% held back and seed 1, the fit part is 42 accounts (14 won and 28 lost) and the test part is 5 accounts (2 won and 3 lost)."
  );
});

test("the check is refused when the fit part is too small, with the floors and the counts stated", () => {
  const out = hold({ share: 40 });
  assert.equal(out.ok, false);
  assert.match(out.message, /^No holdout check on this file\. /);
  assert.match(out.message, /the fit part is 29 accounts \(10 won and 19 lost\) and the test part is 18 accounts \(6 won and 12 lost\)\.$/);
  assert.equal(hold({ share: 50 }).ok, false);
});

test("the floors are the suggestion's own for the fit part, and twice the small-group floor for the test part", () => {
  assert.deepEqual(Backtest.HOLDOUT, { share: 30, minShare: 10, maxShare: 50, seed: 1, maxSeed: 999999, minTest: 2 * Backtest.MIN_GROUP });
  // 43 with an outcome at 30%: 30 in the fit part and 13 in the test part is just enough.
  const just = bigFile(43);
  const out = Backtest.holdout(just);
  assert.ok(out.ok || /No holdout check/.test(out.message));
  // No file is let through with a part under a floor, whatever the share and seed.
  for (const count of [20, 30, 40, 43, 50, 60, 80]) {
    for (const share of [10, 20, 30, 40, 50]) {
      for (const seed of [0, 1, 2]) {
        const input = Object.assign(bigFile(count), { share, seed });
        const got = Backtest.holdout(input);
        if (!got.ok) continue;
        assert.ok(got.fit.decided >= Backtest.SUGGEST_MIN && got.fit.won >= Backtest.SUGGEST_MIN_SIDE && got.fit.lost >= Backtest.SUGGEST_MIN_SIDE, `${count} ${share} ${seed}`);
        assert.ok(got.test.decided >= Backtest.HOLDOUT.minTest && got.test.won >= Backtest.MIN_GROUP && got.test.lost >= Backtest.MIN_GROUP, `${count} ${share} ${seed}`);
      }
    }
  }
});

test("with enough accounts the check sets tier A on the test part before and after, with the counts and how far one account moves it", () => {
  const out = Backtest.holdout(bigFile(400));
  assert.equal(out.ok, true);
  assert.equal(out.fit.decided + out.test.decided, 400);
  assert.equal(out.test.decided, Math.round((out.fit.won + out.test.won) * 0.3) + Math.round((out.fit.lost + out.test.lost) * 0.3));
  assert.match(out.verdict, /^In the test part, tier A won \d+ of \d+ \(\d+%\) with the weights in use and \d+ of \d+ \(\d+%\) with the weights fitted on the fit part\. That is (higher with the fitted weights, on accounts they were not fitted to|lower with the fitted weights, on accounts they were not fitted to|the same rate either way)\. One account moves the smaller of those two groups by about \d+ points?\./);
  assert.match(out.verdict, /The same-accounts figure, for comparison: with weights fitted on all 400 accounts and counted on those same accounts, tier A goes from /);
  // The words follow the two rates.
  const top = out.tiers[0].groups;
  const word = top[1].rate > top[0].rate ? "higher" : top[1].rate < top[0].rate ? "lower" : "the same rate";
  assert.ok(out.verdict.includes("That is " + word));
  // The weight that mattered less in the made-up outcomes comes out lower.
  assert.ok(out.weights[1].suggested < out.weights[0].suggested);
});

test("the check is refused when the fit part gives no weights, and says what the fit part lacked", () => {
  // Every account meets both criteria, so nothing can be compared.
  const input = bigFile(100);
  input.table.rows.forEach((cells) => { cells[1] = "yes"; cells[2] = "yes"; });
  input.result = input.rescore([1, 3]);
  const out = Backtest.holdout(input);
  assert.equal(out.ok, false);
  assert.match(out.message, /^No holdout check: the fit part alone gives no weights\. With 30% held back and seed 1, the fit part is \d+ accounts \(\d+ won and \d+ lost\) and the test part is \d+ accounts \(\d+ won and \d+ lost\)\. On the fit part: No weights are suggested\./);
});

test("with no backtest there is no holdout check", () => {
  assert.deepEqual(hold({ index: -1 }), { ok: false, message: "Pick the column that says won or lost." });
  assert.deepEqual(hold({ won: [] }), { ok: false, message: "Pick at least one value that counts as won and one that counts as lost." });
});

test("a criterion that checks the outcome column keeps its weight in the holdout too", () => {
  const out = hold({ circular: [1] });
  assert.equal(out.weights[1].kind, "kept");
  assert.equal(out.weights[1].suggested, 3);
  assert.match(out.weights[1].math, /Kept\. It checks the outcome column itself/);
});

test("the holdout check changes nothing it was given", () => {
  const weights = WEIGHTS.slice();
  const before = JSON.stringify([result, table, weights, icp]);
  hold({ weights });
  assert.equal(JSON.stringify([result, table, weights, icp]), before);
});

test("the check says in plain words what it shows and what it does not, and claims no proof", () => {
  const out = hold();
  assert.equal(out.rule, Backtest.HOLDOUT_RULE);
  assert.match(out.rule, /The same file, share and seed always give the same split\./);
  assert.match(out.shows, /^What this shows: how tiers built with weights from the fit part did on accounts those weights were not worked out from\./);
  assert.equal(out.limits.length, 5);
  assert.match(out.limits[0], /^The test part is small\./);
  assert.match(out.limits[1], /If you keep the seed that looks best, you have fitted to the test part too\./);
  assert.match(out.limits[2], /It is not a check on accounts from anywhere else\./);
  assert.match(out.limits[3], /Only the weights were kept away from it\./);
  assert.match(out.limits[4], /It does not say a gap is real, or that the profile caused it\./);
  for (const text of [out.rule, out.shows, out.verdict, out.limits.join(" "), Backtest.holdout(bigFile(400)).verdict]) {
    assert.doesNotMatch(text, /statistically|significant|proven|proves|validated|out of sample accuracy|machine learning|guarantee/i);
  }
  // The list handed out is a copy, so nothing can edit the fixed words.
  out.limits.push("x");
  assert.equal(Backtest.HOLDOUT_LIMITS.length, 5);
});
