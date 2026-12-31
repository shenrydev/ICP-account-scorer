// Tests for the change between two runs: reading an earlier scored CSV,
// matching accounts on one column, and what is counted as moved, new,
// missing or left out. Every earlier file here is treated as hostile.
const test = require("node:test");
const assert = require("node:assert/strict");
const Compare = require("../compare.js");
const Rules = require("../rules.js");
const Csv = require("../csv.js");
const Sample = require("../sample.js");
const Report = require("../report.js");
const Backtest = require("../backtest.js");

const table = Csv.parse(Sample.TEXT);
const icp = Rules.normalizeIcp(Sample.ICP);
const result = Rules.scoreAll(icp, table);
const TIERS = { tiers: Rules.TIERS, noScore: Rules.NO_SCORE };

// The scored CSV the page would save for a table and a profile, as text.
function scoredText(profile, accounts, extra) {
  const scored = Rules.scoreAll(profile, accounts);
  const context = Object.assign({ icp: profile, table: accounts, nameIndex: 0, lines: [], tiers: Rules.TIERS, noScore: Rules.NO_SCORE, ai: [], backtest: null, missing: Rules.missingReport(scored) }, extra);
  return "\ufeff" + Csv.serialize(Report.buildCsvRows(scored, context));
}
const read = (text) => Compare.readEarlier(Csv.parse(text, { maxColumns: Compare.MAX_COLUMNS }));
const earlierExample = read(scoredText(icp, table));
const compare = (over) => Compare.compare(Object.assign({ table, result, nameIndex: 0, keyIndex: 0, earlier: earlierExample }, TIERS, over));

// A small file of "is yes" accounts: the id, the name and one cell that decides the score.
const one = Object.assign(Rules.blankIcp(), { criteria: [
  { column: "fit", op: "oneof", role: "score", weight: 3, min: null, max: null, terms: ["yes"] },
  { column: "size", op: "between", role: "score", weight: 1, min: 10, max: null, terms: [] },
] });
const small = (rows) => ({ headers: ["account id", "company", "fit", "size"], rows });
const pair = (before, now, over) => {
  const current = small(now);
  return Compare.compare(Object.assign({ table: current, result: Rules.scoreAll(one, current), nameIndex: 1, keyIndex: 0, earlier: read(scoredText(one, small(before), { nameIndex: 1 })) }, TIERS, over));
};
const kinds = (out) => out.rows.map((entry) => [entry.key, entry.kind]);

// ---- Reading the earlier file ----

test("a scored CSV saved by this tool is read, and its score and tier columns are found", () => {
  assert.equal(earlierExample.ok, true);
  assert.equal(earlierExample.rows.length, 60);
  assert.equal(earlierExample.headers[earlierExample.scoreIndex], "ICP score");
  assert.equal(earlierExample.headers[earlierExample.tierIndex], "ICP tier");
  assert.deepEqual([earlierExample.scoreIndex, earlierExample.tierIndex], [8, 9]);
  assert.equal(earlierExample.truncated, false);
});

test("a file without the two columns is refused, with a message that repeats nothing from the file", () => {
  for (const text of ["a,b\n1,2\n", "ICP score,name\n5,x\n", "ICP tier,name\nA,x\n", "<script>alert(1)</script>,=cmd\nx,y\n", "ICP scores,ICP tiers\n1,A\n"]) {
    const out = read(text);
    assert.equal(out.ok, false, text);
    assert.equal(out.message, "That file has no \"ICP score\" and \"ICP tier\" columns, so it is not a scored CSV from this tool. Use a file saved with \"Download scored CSV\".");
  }
});

test("a file the CSV reader refuses is refused with the reader's own fixed message", () => {
  assert.deepEqual(read(""), { ok: false, message: "That file is empty." });
  assert.deepEqual(read("ICP score,ICP tier\n"), { ok: false, message: "That file has a header row but no accounts under it." });
  assert.equal(read("a\u0000b,c\n1,2\n").ok, false);
  const wide = read(Array.from({ length: Compare.MAX_COLUMNS + 1 }, (unused, i) => "c" + i).join(",") + "\n" + "1,".repeat(Compare.MAX_COLUMNS) + "1\n");
  assert.equal(wide.ok, false);
  assert.match(wide.message, /The limit is 80\./);
  assert.deepEqual(Compare.readEarlier(null), { ok: false, message: "That file could not be read." });
  assert.deepEqual(Compare.readEarlier({ ok: false, message: { toString: () => "x" } }), { ok: false, message: "That file could not be read." });
});

test("the scored copy of the widest file this tool accepts is still read", () => {
  const headers = Array.from({ length: Csv.LIMITS.columns }, (unused, i) => (i === 0 ? "company" : "c" + i));
  const widest = { headers, rows: [headers.map((name, i) => (i === 0 ? "Co A" : "yes"))] };
  const profile = Object.assign(Rules.blankIcp(), { criteria: [{ column: "c1", op: "oneof", role: "score", weight: 1, min: null, max: null, terms: ["yes"] }] });
  const scored = Rules.scoreAll(profile, widest);
  const text = Csv.serialize(Report.buildCsvRows(scored, { icp: profile, table: widest, nameIndex: 0, ai: [{ score: 1, reason: "r", angle: "a" }], backtest: { ok: true, outcomes: ["won"] }, missing: Rules.missingReport(scored) }));
  assert.equal(Csv.parse(text).ok, false);
  const out = read(text);
  assert.equal(out.ok, true);
  assert.equal(out.headers.length, 71);
  assert.ok(out.headers.length <= Compare.MAX_COLUMNS);
});

test("when the file had its own score column, the one this tool added last is the one read", () => {
  assert.equal(Compare.findAdded(["ICP score", "x", "ICP score (2)", "ICP tier"], "ICP score"), 2);
  assert.equal(Compare.findAdded(["icp SCORE", "x"], "ICP score"), 0);
  assert.equal(Compare.findAdded(["ICP score (2)", "ICP score (10)", "ICP score (x)", "ICP score extra", "ICP score ()"], "ICP score"), 1);
  assert.equal(Compare.findAdded(["a", "b"], "ICP score"), -1);
  // A download scored a second time: its old score column stays, and the new one is numbered.
  const again = Csv.parse(scoredText(icp, table));
  const twice = read(scoredText(icp, { headers: again.headers, rows: again.rows }));
  assert.equal(twice.headers[twice.scoreIndex], "ICP score (2)");
  assert.equal(twice.headers[twice.tierIndex], "ICP tier (2)");
});

test("a scored CSV in the shape this tool wrote before the missing data column still compares", () => {
  // The first version's download: the six score columns and nothing after them.
  const old = "company,industry,ICP score,ICP tier,Criteria met,Criteria not met,Missing fields,Notes\r\nYarrowgate Software,Software,100,A,6 of 6,,,\r\nQuillfeather Health,Healthcare,39,Not a fit,4 of 6,,,\r\n";
  const out = compare({ earlier: read(old) });
  assert.equal(out.ok, true);
  assert.deepEqual([out.counts.same, out.counts.added, out.counts.gone], [2, 58, 0]);
});

// ---- Matching and counting ----

test("the example against its own scored CSV: all 60 accounts match and none has changed", () => {
  const out = compare();
  assert.equal(out.ok, true);
  assert.deepEqual(out.counts, { up: 0, down: 0, score: 0, same: 60, added: 0, gone: 0, blankNow: 0, blankEarlier: 0, repeatedNow: 0, repeatedEarlier: 0, unreadable: 0, blockedNow: 0, nowScored: 0, noLongerScored: 0 });
  assert.deepEqual(out.rows, []);
  assert.deepEqual(out.lines, ["Matched on the column \"company\". 60 accounts are in both files: 0 moved up a tier, 0 moved down a tier, 0 changed score within a tier and 60 did not change. 0 accounts are new, and 0 accounts from the earlier file are missing now."]);
});

test("the example after the suggested weights are used: 2 up, 5 down, 25 changed score and 28 the same", () => {
  const after = Rules.scoreAll(Rules.withWeights(icp, [3, 2.8, 2.4, 2.6, 0, 1, 0]), table);
  const out = compare({ result: after });
  assert.deepEqual([out.counts.up, out.counts.down, out.counts.score, out.counts.same, out.counts.added, out.counts.gone], [2, 5, 25, 28, 0, 0]);
  assert.equal(out.rows.length, 32);
  assert.deepEqual(out.rows.slice(0, 7).map((entry) => [entry.key, entry.what, entry.beforeScore, entry.beforeTier, entry.score, entry.tier, entry.delta]), [
    ["Emberglow Apps", "Tier up", 75, "B", 80, "A", 5],
    ["Birchbark Ledger", "Tier up", 75, "B", 80, "A", 5],
    ["Fennimore Capital Tech", "Tier down", 67, "B", 58, "C", -9],
    ["Ravenscar Billing", "Tier down", 67, "B", 58, "C", -9],
    ["Rumblebee Apps", "Tier down", 42, "C", 34, "Not a fit", -8],
    ["Wobblestone Software", "Tier down", 83, "A", 78, "B", -5],
    ["Cinderpath Pay", "Tier down", 83, "A", 78, "B", -5],
  ]);
  // Each row points at the account's row in the file on the page.
  out.rows.forEach((entry) => assert.equal(table.rows[entry.row][0], entry.key));
});

test("changes are listed tier moves first, then score moves, new and missing, largest move first within each", () => {
  const out = pair(
    [["1", "Up", "", "5"], ["2", "Down", "yes", "50"], ["3", "Nudge", "", "5"], ["4", "Same", "yes", "50"], ["5", "Gone", "yes", "50"], ["7", "Big up", "", ""]],
    [["6", "New", "yes", "50"], ["4", "Same", "yes", "50"], ["3", "Nudge", "", "50"], ["2", "Down", "", "50"], ["1", "Up", "yes", "5"], ["7", "Big up", "yes", "50"]]
  );
  assert.deepEqual(kinds(out), [["7", "up"], ["1", "up"], ["2", "down"], ["3", "score"], ["6", "added"], ["5", "gone"]]);
  assert.deepEqual(out.rows.map((entry) => entry.delta), [100, 75, -75, 25, null, null]);
  assert.deepEqual(out.counts, { up: 2, down: 1, score: 1, same: 1, added: 1, gone: 1, blankNow: 0, blankEarlier: 0, repeatedNow: 0, repeatedEarlier: 0, unreadable: 0, blockedNow: 0, nowScored: 0, noLongerScored: 0 });
  assert.equal(out.rows[4].beforeTier, "");
  assert.equal(out.rows[5].tier, "");
  assert.equal(out.rows[5].row, -1);
  assert.equal(out.rows[5].name, "Gone");
});

test("accounts are matched without regard to capitals or extra spaces", () => {
  const out = pair([[" acme-01 ", "Acme", "yes", "50"], ["B  2", "Bee", "yes", "50"]], [["ACME-01", "Acme Renamed", "yes", "50"], ["b 2", "Bee", "", "50"]]);
  assert.deepEqual([out.counts.same, out.counts.down, out.counts.added, out.counts.gone], [1, 1, 0, 0]);
});

test("a name the download guarded against formulas still matches the name in the file of accounts", () => {
  const names = ["-Dash Co", "=Equals Co", "+Plus Co", "@At Co", "'Quoted Co", "Plain Co"];
  const rows = names.map((name, i) => [name, name, "yes", "50"]);
  const text = scoredText(one, small(rows), { nameIndex: 1 });
  // The download really did put an apostrophe in front of the first four.
  assert.ok(text.includes("\r\n'-Dash Co,'-Dash Co,"));
  assert.ok(text.includes("\r\n'=Equals Co,"));
  const current = small(rows);
  const out = Compare.compare(Object.assign({ table: current, result: Rules.scoreAll(one, current), nameIndex: 1, keyIndex: 0, earlier: read(text) }, TIERS));
  assert.equal(out.counts.same, 6);
  assert.deepEqual([out.counts.added, out.counts.gone], [0, 0]);
  assert.equal(Compare.unguard("'-x"), "-x");
  assert.equal(Compare.unguard("'x"), "'x");
  assert.equal(Compare.unguard("''=x"), "''=x");
});

test("a blank matching value is left out and counted, on either side", () => {
  const out = pair([["", "No id then", "yes", "50"], ["1", "One", "yes", "50"]], [["  ", "No id now", "yes", "50"], ["", "No id two", "yes", "50"], ["1", "One", "yes", "50"]]);
  assert.deepEqual([out.counts.blankNow, out.counts.blankEarlier, out.counts.same, out.counts.added, out.counts.gone], [2, 1, 1, 0, 0]);
  assert.equal(out.lines[1], "Left out, because they cannot be matched one to one: 2 now with a blank cell in that column; 1 in the earlier file with a blank cell in that column.");
});

test("a value in more than one row cannot be matched one to one, so those accounts are left out and counted, never guessed", () => {
  const out = pair(
    [["1", "One", "yes", "50"], ["2", "Two a", "yes", "50"], ["2", "Two b", "", "5"], ["3", "Three", "yes", "50"]],
    [["1", "One a", "yes", "50"], ["1", "One b", "", "5"], ["2", "Two", "yes", "50"], ["3", "Three", "yes", "50"]]
  );
  assert.deepEqual(out.rows, []);
  assert.deepEqual([out.counts.same, out.counts.added, out.counts.gone], [1, 0, 0]);
  assert.deepEqual([out.counts.repeatedNow, out.counts.repeatedEarlier, out.counts.blockedNow], [2, 2, 1]);
  assert.equal(out.lines[1], "Left out, because they cannot be matched one to one: 2 now whose value is in more than one row; 1 now whose row in the earlier file is repeated or cannot be read; 2 in the earlier file whose value is in more than one row.");
});

test("an earlier row whose score or tier is not one this tool writes is left out, and its account is not called new", () => {
  const head = "account id,company,ICP score,ICP tier\r\n";
  for (const [score, tier] of [["101", "A"], ["-1", "A"], ["9.5", "A"], ["abc", "A"], ["80", "S"], ["80", "a"], ["80", ""], ["", "A"], ["50", "No score"], ["1e2", "A"], ["=1+1", "A"], ["80", "<b>A</b>"], ["0x50", "B"], ["80", "__proto__"]]) {
    const current = small([["1", "One", "yes", "50"]]);
    const out = Compare.compare(Object.assign({ table: current, result: Rules.scoreAll(one, current), nameIndex: 1, keyIndex: 0, earlier: read(head + "1,One," + score + "," + tier + "\r\n") }, TIERS));
    assert.deepEqual([out.counts.unreadable, out.counts.blockedNow, out.counts.added, out.counts.gone, out.rows.length], [1, 1, 0, 0, 0], score + " " + tier);
    assert.match(out.lines[1], /1 in the earlier file whose score or tier is not one this tool writes\.$/);
  }
});

test("an account with no score is read from a blank score cell and the No score tier", () => {
  const skip = Object.assign({}, one, { missing: "skip" });
  const before = small([["1", "One", "", ""], ["2", "Two", "yes", "50"]]);
  const text = scoredText(skip, before, { nameIndex: 1 });
  assert.ok(text.includes("\r\n1,One,,,,No score,"));
  const current = small([["1", "One", "yes", "50"], ["2", "Two", "", ""]]);
  const out = Compare.compare(Object.assign({ table: current, result: Rules.scoreAll(skip, current), nameIndex: 1, keyIndex: 0, earlier: read(text) }, TIERS));
  assert.deepEqual(out.rows.map((entry) => [entry.key, entry.kind, entry.beforeScore, entry.beforeTier, entry.score, entry.tier, entry.delta]), [
    ["1", "nowScored", null, "No score", 100, "A", null],
    ["2", "noLongerScored", 100, "A", null, "No score", null],
  ]);
  // Neither is a move between tiers: "No score" is not a tier below Not a fit.
  assert.deepEqual([out.counts.up, out.counts.down, out.counts.nowScored, out.counts.noLongerScored], [0, 0, 1, 1]);
  assert.deepEqual(out.rows.map((entry) => entry.what), ["Now scored", "No longer scored"]);
});

test("the column to match on is an identifier when both files have one, or else the account name", () => {
  assert.equal(Compare.guessKey(["company", "Account ID", "fit"], ["Company", "account_id", "ICP score"], 0), 1);
  assert.equal(Compare.guessKey(["company", "Account ID", "fit"], ["company", "ICP score"], 0), 0);
  assert.equal(Compare.guessKey(["company", "domain"], ["domain", "company"], 0), 1);
  assert.equal(Compare.guessKey(["a", "company"], ["company"], 1), 1);
  assert.equal(Compare.guessKey(["a", "b"], ["b"], 0), 1);
  assert.equal(Compare.guessKey(["a", "b"], ["c"], 0), -1);
  assert.equal(Compare.guessKey(["a"], ["a"], -1), 0);
  assert.equal(Compare.guessKey(table.headers, earlierExample.headers, 0), 0);
});

test("matching on a column the earlier file does not have is refused, and so is matching on the score itself", () => {
  const message = "The earlier file has no column with the same name as the one picked to match on. Pick a column that is in both files.";
  const current = { headers: ["company", "new column", "ICP score"], rows: [["Yarrowgate Software", "x", "1"]] };
  const scored = Rules.scoreAll(icp, current);
  assert.deepEqual(Compare.compare(Object.assign({ table: current, result: scored, nameIndex: 0, keyIndex: 1, earlier: earlierExample }, TIERS)), { ok: false, message });
  assert.deepEqual(Compare.compare(Object.assign({ table: current, result: scored, nameIndex: 0, keyIndex: 2, earlier: earlierExample }, TIERS)), { ok: false, message });
  assert.deepEqual(compare({ keyIndex: -1 }), { ok: false, message: "Pick the column to match accounts on." });
  assert.deepEqual(compare({ keyIndex: 99 }), { ok: false, message: "Pick the column to match accounts on." });
  assert.deepEqual(compare({ keyIndex: "0" }).ok, true);
  assert.deepEqual(compare({ earlier: null }), { ok: false, message: "Pick an earlier scored CSV first." });
  assert.deepEqual(compare({ earlier: { ok: false, message: "x" } }), { ok: false, message: "Pick an earlier scored CSV first." });
});

test("an earlier file cut at 10,000 accounts says an account past that point may show as new", () => {
  const out = compare({ earlier: Object.assign({}, earlierExample, { truncated: true }) });
  assert.equal(out.lines[out.lines.length - 1], "The earlier file was cut at its first 10,000 accounts, so an account past that point may show as new.");
});

test("the comparison says it cannot tell a change in the data from a change in the profile", () => {
  assert.equal(compare().note, Compare.NOTE);
  assert.match(Compare.NOTE, /A change can come from the account's data, from an edit to the profile, or from both\. The earlier file does not hold the profile it was scored with, so the page cannot say which\./);
});

// ---- Hostile files ----

test("values chosen to break a lookup are matched as plain text and change nothing else", () => {
  const nasty = ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", "__defineGetter__"];
  const rows = nasty.map((name) => [name, name, "yes", "50"]);
  const out = pair(rows, rows.concat([["prototype", "prototype", "yes", "50"]]));
  assert.deepEqual([out.counts.same, out.counts.added, out.counts.gone], [6, 1, 0]);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, "1"), false);
  const gone = pair(rows, [["x", "x", "yes", "50"]]);
  assert.deepEqual(gone.rows.filter((entry) => entry.kind === "gone").map((entry) => entry.key), nasty);
});

test("markup and formulas in an earlier file come back as the same plain text, and the download makes the formulas safe", () => {
  const head = "account id,company,ICP score,ICP tier\r\n";
  const text = head + '"=HYPERLINK(""http://evil.example"",""x"")","<img src=x onerror=alert(1)>",80,A\r\n' + '@SUM(1),"</td><script>alert(2)</script>",10,Not a fit\r\n' + "+cmd|' /C calc'!A0,-2+3,55,C\r\n";
  const current = small([["safe", "Safe Co", "yes", "50"]]);
  const out = Compare.compare(Object.assign({ table: current, result: Rules.scoreAll(one, current), nameIndex: 1, keyIndex: 0, earlier: read(text) }, TIERS));
  assert.equal(out.counts.gone, 3);
  const gone = out.rows.filter((entry) => entry.kind === "gone");
  assert.deepEqual(gone.map((entry) => entry.key), ['=HYPERLINK("http://evil.example","x")', "@SUM(1)", "+cmd|' /C calc'!A0"]);
  assert.deepEqual(gone.map((entry) => entry.name), ["<img src=x onerror=alert(1)>", "</td><script>alert(2)</script>", "-2+3"]);
  const csv = Csv.serialize(Compare.buildCsvRows(out));
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "Matched on,Account,Change,Earlier score,Earlier tier,Score now,Tier now,Score change");
  // No cell of the download starts with a character a spreadsheet would run.
  Csv.parse(csv).rows.forEach((cells) => cells.forEach((cell) => assert.doesNotMatch(cell, /^[=+@\t\r]/, cell)));
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil.example"",""x"")"'));
  assert.ok(csv.includes("'@SUM(1)"));
  assert.ok(csv.includes("'+cmd|' /C calc'!A0"));
  assert.ok(csv.includes("'-2+3"));
});

test("the download has a header and one row for each change, with blanks where there is nothing to say", () => {
  const out = pair([["1", "Up", "", "5"], ["5", "Gone", "yes", "50"]], [["6", "New", "yes", "50"], ["1", "Up", "yes", "5"]]);
  assert.deepEqual(Compare.buildCsvRows(out), [
    Compare.HEADERS,
    ["1", "Up", "Tier up", 0, "Not a fit", 75, "B", 75],
    ["6", "New", "New", "", "", 100, "A", ""],
    ["5", "Gone", "Missing", 100, "A", "", "", ""],
  ]);
  // A fall in score is written as a plain negative number, not as text with an apostrophe.
  const down = pair([["1", "Down", "yes", "50"]], [["1", "Down", "", "50"]]);
  assert.equal(Csv.serialize(Compare.buildCsvRows(down)).split("\r\n")[1], "1,Down,Tier down,100,A,25,Not a fit,-75");
  assert.notEqual(Compare.buildCsvRows(out)[0], Compare.HEADERS);
  assert.equal(Compare.FILE_NAME, "icp-account-scorer-changes.csv");
});

test("a change in score is written with its sign on the page", () => {
  assert.deepEqual([5, -5, 0, null].map(Compare.deltaText), ["+5", "-5", "0", ""]);
});

test("a large pair of files is compared quickly, and comparing changes nothing it was given", () => {
  const rows = Array.from({ length: Csv.LIMITS.rows }, (unused, i) => ["id-" + i, "Co " + i, i % 3 === 0 ? "yes" : "no", String(i % 40)]);
  const later = rows.map((cells, i) => (i % 5 === 0 ? [cells[0], cells[1], "yes", "50"] : cells)).slice(100).concat([["new-1", "New", "yes", "50"]]);
  const current = small(later);
  const input = Object.assign({ table: current, result: Rules.scoreAll(one, current), nameIndex: 1, keyIndex: 0, earlier: read(scoredText(one, small(rows), { nameIndex: 1 })) }, TIERS);
  const before = JSON.stringify([input.table, input.earlier, input.result]);
  const started = process.hrtime.bigint();
  const out = Compare.compare(input);
  assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 3000);
  assert.equal(JSON.stringify([input.table, input.earlier, input.result]), before);
  assert.equal(out.counts.gone, 100);
  assert.equal(out.counts.added, 1);
  assert.equal(out.compared, Csv.LIMITS.rows - 100);
  assert.ok(out.counts.up > 0);
});

test("the comparison file has no page, no request, no storage and nothing run as code", () => {
  const code = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "compare.js"), "utf8");
  assert.doesNotMatch(code, /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|\bfetch\b|XMLHttpRequest|localStorage|\beval\b|new Function|innerHTML|JSON\.parse|require\s*\(/);
  assert.doesNotMatch(code, /apiKey|Math\.random|\bDate\b/);
  assert.equal(Backtest.MIN_GROUP, 5);
});

// ---- A move to or from "No score" ----

// With missing data skipped: a blank cell is not checked, so an account with both cells blank has no score.
const skipOne = Object.assign({}, one, { missing: "skip" });
const pairSkip = (before, now) => {
  const current = small(now);
  return Compare.compare(Object.assign({ table: current, result: Rules.scoreAll(skipOne, current), nameIndex: 1, keyIndex: 0, earlier: read(scoredText(skipOne, small(before), { nameIndex: 1 })) }, TIERS));
};

test("an account that had no score and is Not a fit now is listed as Now scored, not as a tier up", () => {
  const out = pairSkip([["1", "One", "", ""]], [["1", "One", "no", ""]]);
  assert.deepEqual(out.rows.map((entry) => [entry.key, entry.kind, entry.what, entry.beforeScore, entry.beforeTier, entry.score, entry.tier, entry.delta]), [["1", "nowScored", "Now scored", null, "No score", 0, "Not a fit", null]]);
  assert.deepEqual([out.counts.up, out.counts.down, out.counts.score, out.counts.same, out.counts.nowScored, out.counts.noLongerScored], [0, 0, 0, 0, 1, 0]);
  assert.equal(out.compared, 1);
  assert.deepEqual(Compare.buildCsvRows(out), [Compare.HEADERS, ["1", "One", "Now scored", "", "No score", 0, "Not a fit", ""]]);
});

test("every move to or from No score has its own kind, whatever the tier on the other side", () => {
  const cells = { A: ["yes", "50"], "Not a fit": ["no", "5"], "No score": ["", ""] };
  for (const from of Object.keys(cells)) {
    for (const to of Object.keys(cells)) {
      const out = pairSkip([["1", "One"].concat(cells[from])], [["1", "One"].concat(cells[to])]);
      const want = from === to ? [] : from === "No score" ? ["nowScored"] : to === "No score" ? ["noLongerScored"] : from === "A" ? ["down"] : ["up"];
      assert.deepEqual(out.rows.map((entry) => entry.kind), want, from + " to " + to);
      assert.equal(out.compared, 1);
      assert.equal(out.counts.up + out.counts.down + out.counts.score + out.counts.same + out.counts.nowScored + out.counts.noLongerScored, 1);
    }
  }
});

test("the counts in words name the accounts that are scored now and the ones that no longer are, and the numbers add up", () => {
  const out = pairSkip(
    [["1", "One", "", ""], ["2", "Two", "yes", "50"], ["3", "Three", "", ""], ["4", "Four", "no", "5"], ["5", "Five", "yes", "50"]],
    [["1", "One", "no", ""], ["2", "Two", "", ""], ["3", "Three", "yes", ""], ["4", "Four", "yes", "50"], ["5", "Five", "yes", "50"]]
  );
  assert.equal(
    out.lines[0],
    "Matched on the column \"account id\". 5 accounts are in both files: 1 moved up a tier, 0 moved down a tier, 0 changed score within a tier and 1 did not change. 2 accounts had no score and are scored now, and 1 account had a score and has none now. 0 accounts are new, and 0 accounts from the earlier file are missing now."
  );
  // Tier moves first, then the accounts scored now, then the ones no longer scored.
  assert.deepEqual(kinds(out), [["4", "up"], ["1", "nowScored"], ["3", "nowScored"], ["2", "noLongerScored"]]);
  assert.deepEqual(Compare.KINDS, ["up", "down", "nowScored", "noLongerScored", "score", "added", "gone"]);
  assert.deepEqual(Compare.KIND_LABELS, { up: "Tier up", down: "Tier down", nowScored: "Now scored", noLongerScored: "No longer scored", score: "Score changed, same tier", added: "New", gone: "Missing" });
});

test("with no move to or from No score, the counts in words are as they were", () => {
  const out = pairSkip([["1", "One", "no", "5"]], [["1", "One", "yes", "50"]]);
  assert.equal(out.lines[0], "Matched on the column \"account id\". 1 account is in both files: 1 moved up a tier, 0 moved down a tier, 0 changed score within a tier and 0 did not change. 0 accounts are new, and 0 accounts from the earlier file are missing now.");
});
