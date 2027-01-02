// Tests for the scoring rules: reading numbers, each kind of check, the
// score, must-haves, disqualifiers, missing data, tiers and coverage.
const test = require("node:test");
const assert = require("node:assert/strict");
const Rules = require("../rules.js");

const crit = (over) => Object.assign({ column: "x", op: "between", role: "score", weight: 1, min: null, max: null, terms: [] }, over);
const icpOf = (criteria, over) => Object.assign(Rules.blankIcp(), { criteria }, over);
const score = (icp, headers, row) => Rules.scoreAll(icp, { headers, rows: [row] }).accounts[0];

// ---- Numbers ----

for (const [text, want] of [
  ["120", 120], [" 120 ", 120], ["1,200", 1200], ["12,345,678", 12345678], ["4.5", 4.5], ["$250", 250], ["$4.5M", 4500000],
  ["250k", 250000], ["250K", 250000], ["2b", 2e9], ["40%", 40], ["-3", -3], ["+7", 7], ["0", 0], ["\u20ac1,000", 1000], ["\u00a350", 50],
]) {
  test(`"${text}" is read as ${want}`, () => assert.equal(Rules.parseNumber(text), want));
}

for (const text of ["", "   ", "about 200", "n/a", "12-50", "1e5", "0x10", "1,20", "..5", "Infinity", "NaN", "1 2", "9".repeat(41), "=1+1"]) {
  test(`${JSON.stringify(text.slice(0, 12))} is not a number`, () => assert.equal(Rules.parseNumber(text), null));
}

test("a huge number stays a real number, and one that is not finite is refused", () => {
  assert.ok(Rules.parseNumber("9".repeat(39) + "b") > 1e47);
  assert.ok(isFinite(Rules.parseNumber("9".repeat(39) + "b")));
  assert.equal(Rules.parseNumber(Infinity), null);
  assert.equal(Rules.parseNumber(NaN), null);
  assert.equal(Rules.parseNumber(12), 12);
  assert.equal(Rules.parseNumber(null), null);
  assert.equal(Rules.parseNumber({}), null);
});

test("typed values are split on commas, semicolons and line breaks", () => {
  assert.deepEqual(Rules.splitTerms(" Software, Fintech ;Health\n\n  Media  Co ,, "), ["Software", "Fintech", "Health", "Media Co"]);
  assert.deepEqual(Rules.splitTerms(""), []);
  assert.deepEqual(Rules.splitTerms(null), []);
});

// ---- Each kind of check ----

for (const [name, criterion, value, want] of [
  ["a number inside the range", crit({ min: 50, max: 500 }), "120", "met"],
  ["the lowest number itself", crit({ min: 50, max: 500 }), "50", "met"],
  ["the highest number itself", crit({ min: 50, max: 500 }), "500", "met"],
  ["a number under the range", crit({ min: 50, max: 500 }), "49", "notmet"],
  ["a number over the range", crit({ min: 50, max: 500 }), "501", "notmet"],
  ["a number with a comma", crit({ min: 1000, max: 2000 }), "1,200", "met"],
  ["only a lowest number", crit({ min: 2022 }), "2030", "met"],
  ["only a lowest number, under it", crit({ min: 2022 }), "2021", "notmet"],
  ["only a highest number", crit({ max: 10 }), "-5", "met"],
  ["zero in a range that starts at zero", crit({ min: 0, max: 10 }), "0", "met"],
  ["a negative range", crit({ min: -10, max: -1 }), "-5", "met"],
  ["a huge number", crit({ min: 1 }), "999,999,999,999", "met"],
  ["a blank cell in a range", crit({ min: 1 }), "  ", "missing"],
  ["text in a range", crit({ min: 1 }), "about 200", "missing"],
  ["one of, same text", crit({ op: "oneof", terms: ["Software", "Fintech"] }), "Fintech", "met"],
  ["one of, other capitals and spaces", crit({ op: "oneof", terms: ["United  States"] }), " united states ", "met"],
  ["one of, only part of the cell", crit({ op: "oneof", terms: ["Software"] }), "Software and services", "notmet"],
  ["one of, a blank cell", crit({ op: "oneof", terms: ["Software"] }), "", "missing"],
  ["contains, part of the cell", crit({ op: "contains", terms: ["salesforce"] }), "Salesforce; Slack", "met"],
  ["contains, the second value", crit({ op: "contains", terms: ["Zoho", "HubSpot"] }), "hubspot; zoom", "met"],
  ["contains, none of the values", crit({ op: "contains", terms: ["Zoho"] }), "Pipedrive", "notmet"],
  ["contains, a blank cell", crit({ op: "contains", terms: ["Zoho"] }), "", "missing"],
  ["contains none of, a clean cell", crit({ op: "notcontains", terms: ["agency", "reseller"] }), "Direct seller", "met"],
  ["contains none of, a match", crit({ op: "notcontains", terms: ["agency", "reseller"] }), "Marketing Agency", "notmet"],
  ["contains none of, a blank cell", crit({ op: "notcontains", terms: ["agency"] }), "", "missing"],
  ["not blank, a filled cell", crit({ op: "notblank" }), "x", "met"],
  ["not blank, a blank cell", crit({ op: "notblank" }), "   ", "notmet"],
  ["not blank, a zero", crit({ op: "notblank" }), "0", "met"],
]) {
  test(`check: ${name} is ${want}`, () => assert.equal(Rules.evaluate(criterion, value).outcome, want));
}

test("text where a number is needed is marked as unreadable, a blank is not", () => {
  assert.equal(Rules.evaluate(crit({ min: 1 }), "many").unreadable, true);
  assert.equal(Rules.evaluate(crit({ min: 1 }), "").unreadable, false);
});

test("a value with characters that mean something in a pattern is compared as plain text", () => {
  assert.equal(Rules.evaluate(crit({ op: "contains", terms: [".*"] }), "anything").outcome, "notmet");
  assert.equal(Rules.evaluate(crit({ op: "contains", terms: ["c++ (v2)"] }), "Uses C++ (v2) daily").outcome, "met");
});

// ---- The score ----

const headers = ["industry", "employees", "country"];
const three = () => [
  crit({ column: "industry", op: "oneof", terms: ["Software"], weight: 3 }),
  crit({ column: "employees", min: 50, max: 500, weight: 2 }),
  crit({ column: "country", op: "oneof", terms: ["Canada"], weight: 1 }),
];

for (const [row, want, met] of [
  [["Software", "100", "Canada"], 100, 3],
  [["Software", "100", "France"], 83, 2],
  [["Software", "10", "Canada"], 67, 2],
  [["Retail", "100", "Canada"], 50, 2],
  [["Software", "10", "France"], 50, 1],
  [["Retail", "100", "France"], 33, 1],
  [["Retail", "10", "Canada"], 17, 1],
  [["Retail", "10", "France"], 0, 0],
]) {
  test(`weights 3, 2 and 1: ${row.join(", ")} scores ${want}`, () => {
    const account = score(icpOf(three()), headers, row);
    assert.equal(account.score, want);
    assert.equal(account.metCount, met);
    assert.equal(account.counted, 3);
  });
}

test("the score is the weighted share met, rounded to a whole number", () => {
  const icp = icpOf([crit({ column: "a", op: "notblank", weight: 1 }), crit({ column: "b", op: "notblank", weight: 1 }), crit({ column: "c", op: "notblank", weight: 1 })]);
  assert.equal(score(icp, ["a", "b", "c"], ["x", "", ""]).score, 33);
  assert.equal(score(icp, ["a", "b", "c"], ["x", "x", ""]).score, 67);
});

test("weights can be fractions, and a weight of zero adds nothing", () => {
  const icp = icpOf([crit({ column: "a", op: "notblank", weight: 0.5 }), crit({ column: "b", op: "notblank", weight: 1.5 }), crit({ column: "c", op: "notblank", weight: 0 })]);
  assert.equal(score(icp, ["a", "b", "c"], ["x", "", "x"]).score, 25);
  assert.equal(score(icp, ["a", "b", "c"], ["", "x", ""]).score, 75);
});

test("a profile with no criteria gives no score", () => {
  const account = score(icpOf([]), headers, ["Software", "1", "x"]);
  assert.equal(account.score, null);
  assert.equal(account.tier, "No score");
});

test("criteria that all weigh zero give no score", () => {
  const account = score(icpOf([crit({ column: "industry", op: "notblank", weight: 0 })]), headers, ["Software", "1", "x"]);
  assert.equal(account.score, null);
  assert.equal(account.tier, "No score");
});

test("the breakdown lists every criterion with its outcome, value and weight", () => {
  const account = score(icpOf(three()), headers, ["Software", "", "France"]);
  assert.deepEqual(
    account.details.map((d) => [d.label, d.outcome, d.value, d.weight, d.counted]),
    [
      ["industry is one of: Software", "met", "Software", 3, true],
      ["employees is between 50 and 500", "missing", "", 2, true],
      ["country is one of: Canada", "notmet", "France", 1, true],
    ]
  );
  assert.deepEqual(account.met, ["industry is one of: Software"]);
  assert.deepEqual(account.notMet, ["employees is between 50 and 500", "country is one of: Canada"]);
  assert.deepEqual(account.missing, ["employees"]);
});

// ---- Missing data ----

test("missing counts as not met by default", () => {
  const account = score(icpOf(three()), headers, ["Software", "", "Canada"]);
  assert.equal(account.score, 67);
  assert.equal(account.counted, 3);
});

test("missing can be left out of the account's math instead", () => {
  const account = score(icpOf(three(), { missing: "skip" }), headers, ["Software", "", "Canada"]);
  assert.equal(account.score, 100);
  assert.equal(account.counted, 2);
  assert.deepEqual(account.missing, ["employees"]);
  assert.equal(account.details[1].counted, false);
});

test("text where a number is needed is missing in both modes", () => {
  assert.equal(score(icpOf(three()), headers, ["Software", "lots", "Canada"]).score, 67);
  assert.equal(score(icpOf(three(), { missing: "skip" }), headers, ["Software", "lots", "Canada"]).score, 100);
});

test("an account with every value missing, left out, has no score", () => {
  const account = score(icpOf(three(), { missing: "skip" }), headers, ["", "", ""]);
  assert.equal(account.score, null);
  assert.equal(account.tier, "No score");
  assert.deepEqual(account.missing, ["industry", "employees", "country"]);
});

test("an account with every value missing, counted, scores 0", () => {
  const account = score(icpOf(three()), headers, ["", "", ""]);
  assert.equal(account.score, 0);
  assert.equal(account.tier, "Not a fit");
});

test("a blank cell fails an is-not-blank check in both modes and is not reported as missing", () => {
  const icp = icpOf([crit({ column: "industry", op: "notblank" })], { missing: "skip" });
  const account = score(icp, headers, ["", "", ""]);
  assert.equal(account.score, 0);
  assert.deepEqual(account.missing, []);
});

test("a column the file does not have is missing for every account", () => {
  const icp = icpOf([crit({ column: "revenue", min: 1 }), crit({ column: "industry", op: "notblank" })]);
  const out = Rules.scoreAll(icp, { headers, rows: [["Software", "1", "x"], ["Retail", "2", "y"]] });
  assert.deepEqual(out.notFound, ["revenue"]);
  assert.deepEqual(out.accounts.map((a) => a.score), [50, 50]);
  assert.deepEqual(out.accounts[0].missing, ["revenue"]);
  assert.deepEqual(out.coverage[0], { column: "revenue", found: false, header: null, blank: 2, unreadable: 0, missing: 2, total: 2 });
});

test("a column used twice is listed once in the missing fields", () => {
  const icp = icpOf([crit({ column: "employees", min: 1 }), crit({ column: "employees", max: 500 })]);
  assert.deepEqual(score(icp, headers, ["x", "", "y"]).missing, ["employees"]);
});

// ---- Must-haves ----

const must = () => [crit({ column: "industry", op: "oneof", terms: ["Software"], role: "must", weight: 1 }), crit({ column: "employees", min: 50, weight: 3 })];

test("a must-have that is met counts like any other criterion", () => {
  const account = score(icpOf(must()), headers, ["Software", "100", ""]);
  assert.equal(account.score, 100);
  assert.equal(account.tier, "A");
  assert.deepEqual(account.mustFailed, []);
});

test("a failed must-have makes the account Not a fit and keeps its score under the C cut-off", () => {
  const account = score(icpOf(must()), headers, ["Retail", "100", ""]);
  assert.equal(account.raw, 75);
  assert.equal(account.score, 39);
  assert.equal(account.tier, "Not a fit");
  assert.equal(account.capped, true);
  assert.deepEqual(account.mustFailed, ["industry is one of: Software"]);
});

test("a failed must-have does not raise a score that was already low", () => {
  const account = score(icpOf(must()), headers, ["Retail", "10", ""]);
  assert.equal(account.score, 0);
  assert.equal(account.capped, false);
  assert.equal(account.tier, "Not a fit");
});

test("in cap mode a failed must-have caps the score, and the tier follows the capped score", () => {
  const account = score(icpOf(must(), { mustMode: "cap", cap: 60 }), headers, ["Retail", "100", ""]);
  assert.equal(account.score, 60);
  assert.equal(account.tier, "B");
  assert.equal(account.capped, true);
});

test("a cap of 0 sends a failed must-have to 0", () => {
  const account = score(icpOf(must(), { mustMode: "cap", cap: 0 }), headers, ["Retail", "100", ""]);
  assert.equal(account.score, 0);
  assert.equal(account.tier, "Not a fit");
});

test("with a C cut-off of 0, a failed must-have is still Not a fit", () => {
  const account = score(icpOf(must(), { tiers: { a: 80, b: 40, c: 0 } }), headers, ["Retail", "100", ""]);
  assert.equal(account.score, 0);
  assert.equal(account.tier, "Not a fit");
});

test("a must-have whose value is missing fails when missing counts as not met", () => {
  const account = score(icpOf(must()), headers, ["", "100", ""]);
  assert.equal(account.tier, "Not a fit");
  assert.deepEqual(account.mustFailed, ["industry is one of: Software"]);
});

test("a must-have whose value is missing is left out when missing is left out", () => {
  const account = score(icpOf(must(), { missing: "skip" }), headers, ["", "100", ""]);
  assert.equal(account.score, 100);
  assert.equal(account.tier, "A");
  assert.deepEqual(account.mustFailed, []);
  assert.deepEqual(account.missing, ["industry"]);
});

test("a must-have with a weight of zero is a gate that adds nothing to the score", () => {
  const icp = icpOf([crit({ column: "industry", op: "oneof", terms: ["Software"], role: "must", weight: 0 }), crit({ column: "employees", min: 50 })]);
  assert.equal(score(icp, headers, ["Software", "100", ""]).score, 100);
  assert.equal(score(icp, headers, ["Retail", "100", ""]).tier, "Not a fit");
});

test("a failed must-have that is the only criterion and weighs zero scores 0", () => {
  const icp = icpOf([crit({ column: "industry", op: "notblank", role: "must", weight: 0 })]);
  const account = score(icp, headers, ["", "", ""]);
  assert.equal(account.score, 0);
  assert.equal(account.tier, "Not a fit");
});

// ---- Disqualifiers ----

const dq = () => [crit({ column: "employees", min: 50 }), crit({ column: "industry", op: "oneof", terms: ["Government"], role: "disqualify", weight: 0 })];

test("a disqualifier that matches sends the score to 0 and the tier to Not a fit", () => {
  const account = score(icpOf(dq()), headers, ["Government", "100", ""]);
  assert.equal(account.raw, 100);
  assert.equal(account.score, 0);
  assert.equal(account.tier, "Not a fit");
  assert.deepEqual(account.disqualified, ["industry is one of: Government"]);
});

test("a disqualifier that does not match changes nothing and is not part of the score", () => {
  const account = score(icpOf(dq()), headers, ["Software", "100", ""]);
  assert.equal(account.score, 100);
  assert.equal(account.counted, 1);
  assert.deepEqual(account.disqualified, []);
  assert.deepEqual(account.notMet, []);
});

test("a blank cell never disqualifies, in either mode, and is reported as missing", () => {
  for (const missing of ["fail", "skip"]) {
    const account = score(icpOf(dq(), { missing }), headers, ["", "100", ""]);
    assert.equal(account.score, 100);
    assert.deepEqual(account.disqualified, []);
    assert.deepEqual(account.missing, ["industry"]);
  }
});

test("a disqualifier's weight is ignored", () => {
  const icp = icpOf([crit({ column: "employees", min: 50 }), crit({ column: "industry", op: "oneof", terms: ["Government"], role: "disqualify", weight: 100 })]);
  assert.equal(score(icp, headers, ["Software", "100", ""]).score, 100);
});

test("a disqualifier wins over a met must-have", () => {
  const icp = icpOf(must().concat([crit({ column: "country", op: "oneof", terms: ["Nowhere"], role: "disqualify" })]));
  const account = score(icp, headers, ["Software", "100", "Nowhere"]);
  assert.equal(account.score, 0);
  assert.equal(account.tier, "Not a fit");
});

// ---- Tiers ----

for (const [value, want] of [[100, "A"], [80, "A"], [79, "B"], [60, "B"], [59, "C"], [40, "C"], [39, "Not a fit"], [0, "Not a fit"], [null, "No score"]]) {
  test(`with the example cut-offs, a score of ${value} is ${want}`, () => assert.equal(Rules.tierFor(value, Rules.DEFAULT_TIERS), want));
}

test("the cut-offs can be changed", () => {
  const tiers = { a: 90, b: 50, c: 10 };
  assert.deepEqual([95, 90, 89, 50, 49, 10, 9].map((s) => Rules.tierFor(s, tiers)), ["A", "A", "B", "B", "C", "C", "Not a fit"]);
});

for (const [name, raw] of [
  ["out of order", { a: 60, b: 80, c: 40 }], ["two the same", { a: 80, b: 80, c: 40 }], ["over 100", { a: 101, b: 60, c: 40 }],
  ["below 0", { a: 80, b: 60, c: -1 }], ["a fraction", { a: 80.5, b: 60, c: 40 }], ["text", { a: "high", b: 60, c: 40 }],
  ["blank", { a: "", b: 60, c: 40 }], ["one missing", { a: 80, b: 60 }], ["not a number", { a: NaN, b: 60, c: 40 }], ["a list", [80, 60, 40]], ["nothing", null],
]) {
  test(`cut-offs that are ${name} are refused`, () => assert.equal(Rules.normalizeTiers(raw), null));
}

test("cut-offs typed as text are accepted when they are whole numbers", () => {
  assert.deepEqual(Rules.normalizeTiers({ a: "90", b: " 50 ", c: "0" }), { a: 90, b: 50, c: 0 });
  assert.deepEqual(Rules.normalizeTiers({ a: 100, b: 1, c: 0 }), { a: 100, b: 1, c: 0 });
});

// ---- Criteria that are not finished ----

for (const [name, criterion, reason] of [
  ["no column", crit({ column: "", min: 1 }), /Pick a column/],
  ["a range with no numbers", crit({}), /lowest or a highest/],
  ["a range upside down", crit({ min: 10, max: 5 }), /above the highest/],
  ["one-of with no values", crit({ op: "oneof" }), /at least one value/],
  ["contains with no values", crit({ op: "contains" }), /at least one value/],
  ["contains-none with no values", crit({ op: "notcontains" }), /at least one value/],
]) {
  test(`a criterion with ${name} is not used`, () => {
    assert.match(Rules.incompleteReason(criterion), reason);
    const out = Rules.scoreAll(icpOf([criterion, crit({ column: "industry", op: "notblank" })]), { headers, rows: [["Software", "1", "x"]] });
    assert.equal(out.usable, 1);
    assert.equal(out.incomplete, 1);
    assert.equal(out.accounts[0].score, 100);
    assert.equal(out.accounts[0].details.length, 1);
  });
}

test("a finished criterion has no reason against it", () => {
  assert.equal(Rules.incompleteReason(crit({ min: 5, max: 5 })), "");
  assert.equal(Rules.incompleteReason(crit({ op: "notblank" })), "");
});

// ---- Plain words ----

for (const [criterion, want] of [
  [crit({ column: "employees", min: 50, max: 500 }), "employees is between 50 and 500"],
  [crit({ column: "year", min: 2022 }), "year is at least 2022"],
  [crit({ column: "employees", max: 500 }), "employees is at most 500"],
  [crit({ column: "industry", op: "oneof", terms: ["A", "B"] }), "industry is one of: A, B"],
  [crit({ column: "tech", op: "contains", terms: ["A"] }), "tech contains any of: A"],
  [crit({ column: "tech", op: "notcontains", terms: ["A", "B"] }), "tech contains none of: A, B"],
  [crit({ column: "site", op: "notblank" }), "site is not blank"],
]) {
  test(`in plain words: ${want}`, () => assert.equal(Rules.describe(criterion), want));
}

test("the profile in plain words leaves out unfinished criteria and names each kind", () => {
  const icp = icpOf([
    crit({ column: "a", op: "notblank", weight: 2 }),
    crit({ column: "b", op: "notblank", role: "must", weight: 3 }),
    crit({ column: "c", op: "oneof", terms: ["x"], role: "disqualify" }),
    crit({ column: "d" }),
  ]);
  assert.deepEqual(Rules.describeIcp(icp), ["a is not blank (weight 2)", "b is not blank (must have, weight 3)", "c is one of: x (disqualifies the account)"]);
});

// ---- Columns ----

for (const [wanted, hdrs, want] of [
  ["employees", ["Company", "employees"], 1],
  ["Employees", ["company", "EMPLOYEES "], 1],
  ["employee count", ["Employee_Count", "x"], 0],
  ["employees", ["Name", "Headcount"], 1],
  ["industry", ["Sector", "Name"], 0],
  ["annual revenue band", ["Revenue", "x"], 0],
  ["employees", ["Name", "Country"], -1],
  ["", ["Name"], -1],
  ["__proto__", ["Name"], -1],
]) {
  test(`the column "${wanted}" in [${hdrs.join(", ")}] is at ${want}`, () => assert.equal(Rules.matchHeader(hdrs, wanted), want));
}

test("an exact header wins over one that only means the same", () => {
  assert.equal(Rules.matchHeader(["Headcount", "employees"], "employees"), 1);
});

test("the guess finds the usual columns by their names", () => {
  const guess = Rules.guessColumns(["Account Name", "Sector", "Headcount", "HQ Country", "Revenue", "Tech Stack", "Funding Year", "Domain", "Notes"]);
  assert.deepEqual(guess, { name: "Account Name", industry: "Sector", employees: "Headcount", country: "HQ Country", revenue: "Revenue", tech: "Tech Stack", funding: "Funding Year", website: "Domain" });
});

test("the guess is null for a kind of column the file does not have", () => {
  const guess = Rules.guessColumns(["id", "notes"]);
  Object.keys(guess).forEach((kind) => assert.equal(guess[kind], null));
});

test("a column of numbers is seen as numbers, and a column of words is not", () => {
  const rows = [["Software", "120"], ["Fintech", "1,200"], ["Software", ""], ["Retail", "45"]];
  const words = Rules.profileColumn(rows, 0);
  assert.equal(words.numeric, false);
  assert.deepEqual(words.values, ["Software", "Fintech", "Retail"]);
  assert.equal(words.distinct, 3);
  const numbers = Rules.profileColumn(rows, 1);
  assert.equal(numbers.numeric, true);
  assert.equal(numbers.filled, 3);
});

test("an empty column is not numbers and has no values", () => {
  assert.deepEqual(Rules.profileColumn([[""], [" "]], 0), { filled: 0, numeric: false, distinct: 0, values: [] });
});

// ---- Scoring a whole file ----

test("scoring a file counts each tier, in file order, and ranks best first", () => {
  const rows = [["Retail", "10", "France"], ["Software", "100", "Canada"], ["Software", "100", "France"], ["Software", "10", "France"], ["Software", "100", "Canada"]];
  const out = Rules.scoreAll(icpOf(three()), { headers, rows });
  assert.deepEqual(out.accounts.map((a) => a.score), [0, 100, 83, 50, 100]);
  assert.deepEqual(out.counts, { A: 3, B: 0, C: 1, "Not a fit": 1, "No score": 0 });
  assert.deepEqual(out.order, [1, 4, 2, 3, 0]);
  assert.equal(out.total, 5);
  assert.equal(out.usable, 3);
});

test("accounts with no score are ranked last", () => {
  const out = Rules.scoreAll(icpOf(three(), { missing: "skip" }), { headers, rows: [["", "", ""], ["Retail", "10", "France"], ["Software", "100", "Canada"]] });
  assert.deepEqual(out.order, [2, 1, 0]);
  assert.equal(out.counts["No score"], 1);
});

test("coverage counts blanks and unreadable numbers for each column the profile uses", () => {
  const rows = [["Software", "100", ""], ["", "lots", "Canada"], ["Retail", "", ""]];
  const out = Rules.scoreAll(icpOf(three()), { headers, rows });
  assert.deepEqual(
    out.coverage.map((c) => [c.column, c.blank, c.unreadable, c.missing, c.total]),
    [["industry", 1, 0, 1, 3], ["employees", 1, 1, 2, 3], ["country", 2, 0, 2, 3]]
  );
});

test("a file with no rows scores nothing and does not fail", () => {
  const out = Rules.scoreAll(icpOf(three()), { headers, rows: [] });
  assert.equal(out.total, 0);
  assert.deepEqual(out.order, []);
  assert.deepEqual(Rules.scoreAll(icpOf(three()), null).accounts, []);
});

test("a row shorter than the header is scored as if the cells were blank", () => {
  assert.equal(score(icpOf(three()), headers, ["Software"]).score, 50);
});

test("a criterion finds its column by meaning when the header is worded differently", () => {
  const icp = icpOf([crit({ column: "employees", min: 50 })]);
  assert.equal(score(icp, ["Name", "Headcount"], ["x", "100"]).score, 100);
});

// ---- Profiles from outside ----

const good = () => ({ name: "Mine", description: "We sell to software firms.", missing: "skip", mustMode: "cap", cap: 30, tiers: { a: 90, b: 70, c: 50 }, criteria: [crit({ column: "employees", min: 1, max: 9 }), crit({ column: "industry", op: "oneof", terms: ["Software"], role: "must", weight: 2.5 })] });

test("a well formed profile comes back as a clean copy", () => {
  const raw = good();
  const out = Rules.normalizeIcp(raw);
  assert.deepEqual(out, raw);
  assert.notEqual(out, raw);
  assert.notEqual(out.criteria[0], raw.criteria[0]);
});

for (const [name, change] of [
  ["not an object", () => "icp"],
  ["a list", () => []],
  ["a name that is too long", (p) => ((p.name = "x".repeat(81)), p)],
  ["a name that is a number", (p) => ((p.name = 5), p)],
  ["a description that is too long", (p) => ((p.description = "x".repeat(1001)), p)],
  ["a description that is a list", (p) => ((p.description = ["x"]), p)],
  ["an unknown missing setting", (p) => ((p.missing = "ignore"), p)],
  ["an unknown must-have setting", (p) => ((p.mustMode = "delete"), p)],
  ["a cap over 100", (p) => ((p.cap = 101), p)],
  ["a cap that is text", (p) => ((p.cap = "39"), p)],
  ["cut-offs out of order", (p) => ((p.tiers = { a: 1, b: 2, c: 3 }), p)],
  ["criteria that are not a list", (p) => ((p.criteria = { 0: crit({ min: 1 }) }), p)],
  ["too many criteria", (p) => ((p.criteria = Array.from({ length: 21 }, () => crit({ min: 1 }))), p)],
  ["an unknown check", (p) => ((p.criteria[0].op = "regex"), p)],
  ["an unknown kind", (p) => ((p.criteria[0].role = "boost"), p)],
  ["a negative weight", (p) => ((p.criteria[0].weight = -1), p)],
  ["a weight over 100", (p) => ((p.criteria[0].weight = 101), p)],
  ["a weight that is text", (p) => ((p.criteria[0].weight = "3"), p)],
  ["a weight that is not a number", (p) => ((p.criteria[0].weight = NaN), p)],
  ["a lowest number that is text", (p) => ((p.criteria[0].min = "lots"), p)],
  ["a highest number that is infinite", (p) => ((p.criteria[0].max = Infinity), p)],
  ["a column name that is too long", (p) => ((p.criteria[0].column = "x".repeat(121)), p)],
  ["a column that is an object", (p) => ((p.criteria[0].column = { toString: () => "x" }), p)],
  ["values that are not a list", (p) => ((p.criteria[1].terms = "Software"), p)],
  ["a value that is not text", (p) => ((p.criteria[1].terms = [5]), p)],
  ["an empty value", (p) => ((p.criteria[1].terms = [""]), p)],
  ["too many values", (p) => ((p.criteria[1].terms = Array.from({ length: 41 }, (_, i) => "v" + i)), p)],
  ["a criterion that is null", (p) => ((p.criteria[0] = null), p)],
]) {
  test(`a profile with ${name} is refused whole`, () => assert.equal(Rules.normalizeIcp(change(good())), null));
}

test("settings that only exist on a prototype are not read", () => {
  const sneaky = Object.create(good());
  assert.equal(Rules.normalizeIcp(sneaky), null);
});

test("control characters in a name or a column are turned into spaces", () => {
  const raw = good();
  raw.name = "My\u0000\u0007 profile";
  raw.criteria[0].column = "emp\tloyees";
  const out = Rules.normalizeIcp(raw);
  assert.equal(out.name, "My  profile");
  assert.equal(out.criteria[0].column, "emp loyees");
});

test("a blank profile has the example cut-offs, no criteria and the default settings", () => {
  assert.deepEqual(Rules.blankIcp(), { name: "", description: "", missing: "fail", mustMode: "notfit", cap: 39, tiers: { a: 80, b: 60, c: 40 }, criteria: [] });
  assert.deepEqual(Rules.normalizeIcp(Rules.blankIcp()), Rules.blankIcp());
});

test("each blank profile is its own copy", () => {
  const one = Rules.blankIcp();
  one.tiers.a = 1;
  one.criteria.push(1);
  assert.deepEqual(Rules.blankIcp().tiers, { a: 80, b: 60, c: 40 });
  assert.deepEqual(Rules.blankIcp().criteria, []);
});

// ---- The missing data report ----

const Csv = require("../csv.js");
const Sample = require("../sample.js");

test("each detail says why a criterion could not be checked, and nothing when it could", () => {
  const icp = icpOf([crit({ column: "employees", min: 1 }), crit({ column: "industry", op: "oneof", terms: ["Software"] }), crit({ column: "revenue", op: "notblank" })]);
  const reasons = (row) => score(icp, ["industry", "employees"], row).details.map((detail) => detail.reason);
  assert.deepEqual(reasons(["Software", "12"]), ["", "", "nocolumn"]);
  assert.deepEqual(reasons(["", ""]), ["blank", "blank", "nocolumn"]);
  assert.deepEqual(reasons(["   ", "about 200"]), ["unreadable", "blank", "nocolumn"]);
  // A blank cell under an is-not-blank check is checked and not met. It is not missing.
  assert.deepEqual(score(icpOf([crit({ column: "industry", op: "notblank" })]), ["industry"], [""]).details[0].reason, "");
});

test("the example's missing data report counts 21 checks in 15 accounts, split by reason", () => {
  const table = Csv.parse(Sample.TEXT);
  const result = Rules.scoreAll(Rules.normalizeIcp(Sample.ICP), table);
  const report = Rules.missingReport(result);
  assert.deepEqual([report.total, report.affected, report.checks], [60, 15, 21]);
  assert.deepEqual(
    report.criteria.map((row) => [row.column, row.role, row.missing, row.nocolumn, row.blank, row.unreadable, row.total]),
    [
      ["industry", "must", 0, 0, 0, 0, 60],
      ["employees", "score", 7, 0, 6, 1, 60],
      ["country", "score", 3, 0, 3, 0, 60],
      ["tech used", "score", 3, 0, 3, 0, 60],
      ["last funding year", "score", 5, 0, 5, 0, 60],
      ["annual revenue band", "score", 0, 0, 0, 0, 60],
      ["tech used", "disqualify", 3, 0, 3, 0, 60],
    ]
  );
  assert.equal(report.accounts.length, 60);
  const rumblebee = table.rows.findIndex((row) => row[0] === "Rumblebee Apps");
  assert.deepEqual(
    report.accounts[rumblebee].map((entry) => [entry.label, entry.reason, entry.why]),
    [
      ["employees is between 50 and 500", "unreadable", "unreadable value"],
      ["tech used contains any of: Salesforce, HubSpot", "blank", "blank cell"],
      ["tech used contains any of: Spreadsheets only", "blank", "blank cell"],
    ]
  );
  assert.deepEqual(report.accounts[table.rows.findIndex((row) => row[0] === "Yarrowgate Software")], []);
});

test("the report agrees with the scoring: its counts are the details that came out missing", () => {
  const table = Csv.parse(Sample.TEXT);
  for (const missing of ["fail", "skip"]) {
    const result = Rules.scoreAll(Rules.normalizeIcp(Object.assign({}, Sample.ICP, { missing })), table);
    const report = Rules.missingReport(result);
    let pairs = 0;
    result.accounts.forEach((account, row) => {
      const want = account.details.filter((detail) => detail.outcome === "missing").map((detail) => detail.label);
      assert.deepEqual(report.accounts[row].map((entry) => entry.label), want);
      report.accounts[row].forEach((entry) => assert.equal(entry.counted, missing === "fail" && result.accounts[row].details.find((d) => d.index === entry.index).role !== "disqualify"));
      pairs += want.length;
    });
    assert.equal(report.checks, pairs);
    report.criteria.forEach((row) => assert.equal(row.missing, row.nocolumn + row.blank + row.unreadable));
    // By column, it adds up to what the coverage table says.
    result.coverage.forEach((entry) => {
      const sameColumn = report.criteria.filter((row) => row.column === entry.column);
      sameColumn.filter((row) => !/is not blank/.test(row.label)).forEach((row) => assert.ok(row.missing <= entry.missing));
    });
  }
});

test("a column the file does not have is counted as not mapped for every account, whatever the check", () => {
  const icp = icpOf([crit({ column: "revenue", min: 1 }), crit({ column: "segment", op: "notblank" }), crit({ column: "industry", op: "notblank" }), crit({ column: "half", role: "disqualify", op: "contains", terms: ["x"] })]);
  const result = Rules.scoreAll(icp, { headers: ["industry"], rows: [["Software"], [""], ["Retail"]] });
  const report = Rules.missingReport(result);
  assert.deepEqual(report.criteria.map((row) => [row.column, row.nocolumn, row.blank, row.unreadable, row.missing]), [["revenue", 3, 0, 0, 3], ["segment", 3, 0, 0, 3], ["industry", 0, 0, 0, 0], ["half", 3, 0, 0, 3]]);
  assert.deepEqual([report.affected, report.checks], [3, 9]);
  report.accounts.forEach((entries) => assert.deepEqual(entries.map((entry) => entry.why), ["column not mapped", "column not mapped", "column not mapped"]));
});

test("a criterion that is not finished is not in the report, and an empty file or profile gives an empty one", () => {
  const icp = icpOf([crit({ column: "employees" }), crit({ column: "industry", op: "oneof", terms: [] }), crit({ column: "employees", min: 5 })]);
  const report = Rules.missingReport(Rules.scoreAll(icp, { headers: ["industry", "employees"], rows: [["", ""]] }));
  assert.deepEqual(report.criteria.map((row) => row.index), [2]);
  assert.deepEqual(report.accounts, [[{ index: 2, label: "employees is at least 5", reason: "blank", why: "blank cell", counted: true }]]);
  assert.deepEqual(Rules.missingReport(Rules.scoreAll(icpOf([]), { headers: ["a"], rows: [["1"]] })), { criteria: [], accounts: [[]], affected: 0, checks: 0, total: 1 });
  assert.deepEqual(Rules.missingReport(Rules.scoreAll(icp, { headers: ["a"], rows: [] })), { criteria: [], accounts: [], affected: 0, checks: 0, total: 0 });
  assert.deepEqual(Rules.missingReport(null), { criteria: [], accounts: [], affected: 0, checks: 0, total: 0 });
});

test("hostile column names and values cannot become a reason or a counter in the report", () => {
  const icp = icpOf([crit({ column: "__proto__", min: 1 }), crit({ column: "constructor", op: "oneof", terms: ["x"] }), crit({ column: "missing", min: 1 })]);
  const result = Rules.scoreAll(icp, { headers: ["__proto__", "constructor"], rows: [["nocolumn", ""], ["blank", "unreadable"], ["5", "x"]] });
  const report = Rules.missingReport(result);
  assert.deepEqual(report.criteria.map((row) => [row.nocolumn, row.blank, row.unreadable, row.missing]), [[0, 0, 2, 2], [0, 1, 0, 1], [3, 0, 0, 3]]);
  report.accounts.forEach((entries) => entries.forEach((entry) => assert.ok(Rules.MISSING_REASONS.includes(entry.reason))));
  assert.deepEqual(Object.keys(report.criteria[0]), ["index", "label", "column", "role", "nocolumn", "blank", "unreadable", "missing", "total"]);
});

// ---- What would move an account up a tier ----

const exampleTable = Csv.parse(Sample.TEXT);
const exampleIcp = Rules.normalizeIcp(Sample.ICP);
const exampleResult = Rules.scoreAll(exampleIcp, exampleTable);
const exampleNext = (name) => {
  const row = exampleTable.rows.findIndex((cells) => cells[0] === name);
  return Rules.nextTier(exampleIcp, exampleResult.accounts[row]);
};
// A profile of "is yes" checks on columns a, b, c and so on, with these weights.
const yes = (weights, over) => icpOf(weights.map((weight, i) => crit(Object.assign({ column: "abcdefghijklmnopqrstuvwxyz"[i], op: "oneof", terms: ["yes"], weight }, (over || {})[i]))));
const letters = (count) => "abcdefghijklmnopqrstuvwxyz".slice(0, count).split("");
const upOf = (icp, cells) => Rules.nextTier(icp, score(icp, letters(cells.length), cells));

test("with nothing changed, the what-if arithmetic gives every example account the score and tier it has", () => {
  exampleResult.accounts.forEach((account) => {
    assert.deepEqual(Rules.whatIf(exampleIcp, account.details, [], false), { score: account.score, tier: account.tier });
  });
});

test("the what-if arithmetic agrees with a real rescore under every setting", () => {
  const cells = ["yes", "no", "", "no", "yes"];
  for (const missing of Rules.MISSING) {
    for (const mustMode of Rules.MUST_MODES) {
      const icp = Object.assign(yes([3, 2, 2, 1, 0], { 1: { role: "must" }, 4: { role: "disqualify" } }), { missing, mustMode, cap: 55 });
      const account = score(icp, letters(5), cells);
      // Every set of the three criteria that are not met, with and without the disqualifier.
      for (let bits = 0; bits < 8; bits++) {
        for (const cleared of [false, true]) {
          const flipped = [1, 2, 3].filter((index, at) => bits & (1 << at));
          const changed = cells.map((cell, index) => (flipped.includes(index) ? "yes" : index === 4 && cleared ? "no" : cell));
          const real = score(icp, letters(5), changed);
          assert.deepEqual(Rules.whatIf(icp, account.details, flipped, cleared), { score: real.score, tier: real.tier }, `${missing} ${mustMode} ${bits} ${cleared}`);
        }
      }
    }
  }
});

test("an account in tier A is told it is in the top tier, and one with no score that it has no tier", () => {
  const top = exampleNext("Yarrowgate Software");
  assert.equal(top.kind, "top");
  assert.deepEqual(top.lines, ["Already in tier A, the top tier."]);
  assert.deepEqual(top.options, []);
  const icp = Object.assign(yes([1, 1]), { missing: "skip" });
  const none = upOf(icp, ["", ""]);
  assert.equal(none.kind, "noscore");
  assert.deepEqual(none.lines, ["No criterion could be checked for this account, so it has no tier to move up from. Fill in its missing fields first."]);
});

test("the example's tier B account is one criterion from tier A, with the score each would give", () => {
  const next = exampleNext("Kestrelwood Data Systems");
  assert.equal(next.from, "B");
  assert.equal(next.to, "A");
  assert.equal(next.cutoff, 80);
  assert.deepEqual(next.lines, [
    "To reach tier A (a score of 80 or more), it would need any one of these:",
    "1 criterion: tech used contains any of: Salesforce, HubSpot (not met now). The score would be 92, tier A.",
    "1 criterion: last funding year is at least 2022 (not met now). The score would be 83, tier A.",
  ]);
  assert.deepEqual(next.options.map((option) => [option.items.map((item) => item.index), option.score, option.tier]), [[[3], 92, "A"], [[4], 83, "A"]]);
});

test("every set listed really lifts the account when its cells are changed to meet it", () => {
  const icp = yes([5, 3, 2, 2, 1, 1]);
  const cells = ["no", "no", "yes", "no", "", "no"];
  const account = score(icp, letters(6), cells);
  assert.equal(account.tier, "Not a fit");
  const next = Rules.nextTier(icp, account);
  assert.equal(next.to, "C");
  assert.ok(next.options.length > 0);
  next.options.forEach((option) => {
    const changed = cells.map((cell, index) => (option.items.some((item) => item.index === index) ? "yes" : cell));
    const real = score(icp, letters(6), changed);
    assert.equal(real.score, option.score);
    assert.equal(real.tier, option.tier);
    assert.ok(Rules.tierRank(real.tier) <= Rules.tierRank("C"));
  });
});

test("the smallest set comes first, and a set that holds a smaller one already listed is left out", () => {
  // Met: 4 of 10. Tier C starts at 40, tier B at 60. The heavy one alone gets there, and so do two of the light ones.
  const icp = yes([4, 3, 1, 1, 1]);
  const next = upOf(icp, ["yes", "no", "no", "no", "no"]);
  assert.equal(next.from, "C");
  assert.equal(next.to, "B");
  assert.deepEqual(next.options.map((option) => option.items.map((item) => item.index)), [[1], [2, 3], [2, 4]]);
  assert.deepEqual(next.options.map((option) => option.score), [70, 60, 60]);
  assert.equal(next.more, 1);
  assert.equal(next.lines[next.lines.length - 1], "And 1 more set of the same size.");
  assert.match(next.lines[2], /^2 criteria: c is one of: yes \(not met now\) and d is one of: yes \(not met now\)\. The score would be 60, tier B\.$/);
  // No set listed holds the single criterion that is enough on its own.
  next.options.slice(1).forEach((option) => assert.ok(!option.items.some((item) => item.index === 1)));
});

test("only as many sets as the limit are listed, and the rest of that size are counted", () => {
  const icp = yes([1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  const next = upOf(icp, ["yes", "yes", "yes", "no", "no", "no", "no", "no", "no", "no"]);
  assert.equal(next.from, "Not a fit");
  assert.equal(next.options.length, Rules.NEXT_OPTIONS);
  next.options.forEach((option) => assert.equal(option.items.length, 1));
  assert.equal(next.more, 4);
  assert.match(next.lines.join(" "), /And 4 more sets of the same size\./);
});

test("a failed must-have that makes the account Not a fit is in every set", () => {
  const icp = yes([3, 3, 2, 2], { 0: { role: "must" } });
  const next = upOf(icp, ["no", "no", "yes", "no"]);
  assert.equal(next.from, "Not a fit");
  assert.ok(next.options.length > 0);
  next.options.forEach((option) => {
    assert.equal(option.items[0].index, 0);
    assert.equal(option.items[0].must, true);
  });
  assert.match(next.lines[1], /a is one of: yes \(must-have, not met now\)/);
  // Without the must-have nothing else would do it.
  const account = score(icp, letters(4), ["no", "no", "yes", "no"]);
  assert.equal(Rules.whatIf(icp, account.details, [1, 3], false).tier, "Not a fit");
});

test("with a failed must-have that only caps the score, the must-have is needed only when the cap is in the way", () => {
  const capped = Object.assign(yes([1, 4, 4, 1], { 0: { role: "must" } }), { mustMode: "cap", cap: 65 });
  // 4 of 10 now, tier C. One heavy criterion gives 80, capped at 65: tier B without the must-have.
  const toB = upOf(capped, ["no", "yes", "no", "no"]);
  assert.equal(toB.from, "C");
  assert.deepEqual(toB.options[0].items.map((item) => item.index), [2]);
  assert.equal(toB.options[0].score, 65);
  // From tier B, tier A at 80 is above the cap, so the must-have has to be met.
  const toA = upOf(capped, ["no", "yes", "yes", "no"]);
  assert.equal(toA.from, "B");
  toA.options.forEach((option) => assert.ok(option.items.some((item) => item.index === 0)));
});

test("a disqualifier that matches has to stop matching first, and the page says what that alone would do", () => {
  const next = exampleNext("Tanglewood Learning");
  assert.deepEqual(next.blockers, ["tech used contains any of: Spreadsheets only"]);
  assert.deepEqual(next.lines, [
    "To reach tier C (a score of 40 or more), it would first have to stop matching the disqualifier tech used contains any of: Spreadsheets only. Then it would need this:",
    "1 criterion: industry is one of: Software, Fintech (must-have, not met now). The score would be 83, tier A.",
  ]);
  const icp = yes([3, 1, 0], { 2: { role: "disqualify" } });
  const alone = upOf(icp, ["yes", "yes", "yes"]);
  assert.equal(alone.from, "Not a fit");
  assert.deepEqual(alone.alone, { score: 100, tier: "A" });
  assert.deepEqual(alone.options, []);
  assert.deepEqual(alone.lines, ["To reach tier C (a score of 40 or more), it would first have to stop matching the disqualifier c is one of: yes. That alone would put it at 100, tier A."]);
});

test("a blank cell, an unreadable number and a column the file does not have are each named as what they are now", () => {
  const icp = icpOf([
    crit({ column: "a", op: "oneof", terms: ["yes"], weight: 5 }),
    crit({ column: "b", op: "oneof", terms: ["yes"], weight: 1 }),
    crit({ column: "n", min: 1, weight: 1 }),
    crit({ column: "gone", op: "oneof", terms: ["yes"], weight: 1 }),
  ]);
  const account = Rules.scoreAll(icp, { headers: ["a", "b", "n"], rows: [["yes", "", "lots"]] }).accounts[0];
  const next = Rules.nextTier(icp, account);
  assert.equal(next.from, "B");
  const words = next.lines.join(" ");
  assert.match(words, /b is one of: yes \(blank cell now\)/);
  assert.match(words, /n is at least 1 \(unreadable value now\)/);
  assert.match(words, /gone is one of: yes \(column not mapped now\)/);
});

test("with missing values left out of the math, meeting one adds it to both sides of the fraction", () => {
  const icp = Object.assign(yes([2, 1, 3]), { missing: "skip" });
  // Counted: a met (2) and b not met (1), so 67. c is blank and left out.
  const account = score(icp, letters(3), ["yes", "no", ""]);
  assert.equal(account.score, 67);
  const next = Rules.nextTier(icp, account);
  assert.equal(next.to, "A");
  assert.deepEqual(next.options.map((option) => [option.items.map((item) => item.index), option.score]), [[[2], 83], [[1], 100]]);
  assert.equal(score(icp, letters(3), ["yes", "no", "yes"]).score, 83);
});

test("a criterion with weight 0 is never offered, and when no weight can lift the account the page says so", () => {
  const icp = yes([1, 0, 0]);
  const next = upOf(icp, ["yes", "no", "no"]);
  assert.equal(next.kind, "top");
  const flat = yes([0, 0]);
  const stuck = Rules.nextTier(flat, Object.assign(score(flat, letters(2), ["no", "no"]), { tier: "Not a fit", score: 0 }));
  assert.equal(stuck.kind, "none");
  assert.deepEqual(stuck.lines, ["To reach tier C (a score of 40 or more): no set of criteria gets it there with the weights in use. With every criterion met it would have no score."]);
});

test("the search is bounded: twenty criteria that all have to be met still get an answer, and it is marked as such", () => {
  const icp = Object.assign(yes(Array.from({ length: 20 }, () => 1)), { tiers: { a: 100, b: 99, c: 98 } });
  const cells = Array.from({ length: 20 }, () => "no");
  const account = score(icp, letters(20), cells);
  const started = process.hrtime.bigint();
  const next = Rules.nextTier(icp, account);
  assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 2000);
  assert.equal(next.partial, true);
  assert.equal(next.options.length, 1);
  assert.equal(next.options[0].items.length, 20);
  assert.equal(next.options[0].score, 100);
  assert.match(next.lines[next.lines.length - 1], new RegExp("^The search stopped after " + Rules.NEXT_BUDGET + " sets, so there may be others, and a smaller one may exist\\.$"));
});

test("working out the next tier changes neither the profile nor the account", () => {
  const before = JSON.stringify([exampleIcp, exampleResult.accounts]);
  exampleResult.accounts.forEach((account) => Rules.nextTier(exampleIcp, account));
  assert.equal(JSON.stringify([exampleIcp, exampleResult.accounts]), before);
});

test("every example account gets an answer of a known kind, and every listed set reaches at least the next tier", () => {
  const kinds = {};
  exampleResult.accounts.forEach((account) => {
    const next = Rules.nextTier(exampleIcp, account);
    kinds[next.kind] = (kinds[next.kind] || 0) + 1;
    assert.ok(next.lines.length > 0);
    assert.equal(next.partial, false);
    next.options.forEach((option) => {
      assert.ok(option.score >= next.cutoff);
      assert.ok(Rules.tierRank(option.tier) < Rules.tierRank(account.tier));
      const flipped = option.items.map((item) => item.index);
      assert.deepEqual(Rules.whatIf(exampleIcp, account.details, flipped, next.blockers.length > 0), { score: option.score, tier: option.tier });
    });
  });
  assert.deepEqual(kinds, { top: 9, options: 51 });
});

test("text in a criterion comes back as the same plain text, with nothing added to it", () => {
  const nasty = "<img src=x onerror=alert(1)>";
  const icp = icpOf([crit({ column: nasty, op: "oneof", terms: ["=cmd|' /C calc'!A0", "</script>"], weight: 1 }), crit({ column: "__proto__", op: "notblank", weight: 1 })]);
  const account = Rules.scoreAll(icp, { headers: [nasty, "__proto__"], rows: [["no", "x"]] }).accounts[0];
  const next = Rules.nextTier(icp, account);
  assert.equal(next.options[0].items[0].label, nasty + " is one of: =cmd|' /C calc'!A0, </script>");
  assert.equal(({}).polluted, undefined);
});

test("a copy of a profile with other weights leaves the profile alone and ignores a weight that is not in range", () => {
  const before = JSON.stringify(exampleIcp);
  const copy = Rules.withWeights(exampleIcp, [3, 2.8, 2.4, 2.6, 0, 1, 0]);
  assert.equal(JSON.stringify(exampleIcp), before);
  assert.deepEqual(copy.criteria.map((criterion) => criterion.weight), [3, 2.8, 2.4, 2.6, 0, 1, 0]);
  assert.notEqual(copy.criteria[0].terms, exampleIcp.criteria[0].terms);
  assert.deepEqual(Rules.normalizeIcp(copy), copy);
  const odd = Rules.withWeights(exampleIcp, [-1, 101, NaN, "5", null, Infinity]);
  assert.deepEqual(odd.criteria.map((criterion) => criterion.weight), [3, 3, 2, 2, 1, 1, 0]);
  assert.deepEqual(Rules.withWeights(exampleIcp, "nope").criteria.map((criterion) => criterion.weight), [3, 3, 2, 2, 1, 1, 0]);
  assert.deepEqual(Rules.scoreAll(Rules.withWeights(exampleIcp, []), exampleTable).counts, exampleResult.counts);
});

test("the note under a set says it is arithmetic on the weights in use and makes no claim about the account", () => {
  assert.equal(Rules.NEXT_NOTE, "Worked out from the weights and cut-offs in use and nothing else. It says what the arithmetic needs. It does not say the account can change, or that it should.");
  assert.doesNotMatch(Rules.NEXT_NOTE, /likely|predict|will win|should buy/i);
});

// ---- A must-have that could not be checked, with missing data skipped ----

test("with missing data skipped, a must-have that could not be checked is not forced into every set: one criterion is named when one is enough", () => {
  const icp = icpOf(
    [
      crit({ column: "ind", op: "oneof", terms: ["software"], role: "must", weight: 10 }),
      crit({ column: "a", op: "notblank", weight: 60 }),
      crit({ column: "b", op: "notblank", weight: 40 }),
      crit({ column: "d", op: "notblank", weight: 5 }),
    ],
    { missing: "skip", mustMode: "notfit" }
  );
  const headers = ["ind", "a", "b", "d"];
  const account = score(icp, headers, ["", "x", "", "x"]);
  assert.deepEqual([account.score, account.tier], [62, "B"]);
  // Meeting b alone is enough, as a real rescore shows.
  const real = score(icp, headers, ["", "x", "x", "x"]);
  assert.deepEqual([real.score, real.tier], [100, "A"]);
  const next = Rules.nextTier(icp, account);
  assert.deepEqual(next.options.map((option) => [option.items.map((item) => item.index), option.score, option.tier]), [[[2], 100, "A"]]);
  assert.deepEqual(next.lines.slice(0, 2), ["To reach tier A (a score of 80 or more), it would need this:", "1 criterion: b is not blank (not met now). The score would be 100, tier A."]);
});

test("a must-have that could not be checked is still in every set when missing data counts as not met", () => {
  const icp = icpOf([crit({ column: "ind", op: "oneof", terms: ["software"], role: "must", weight: 10 }), crit({ column: "a", op: "notblank", weight: 60 }), crit({ column: "b", op: "notblank", weight: 40 })], { missing: "fail", mustMode: "notfit" });
  const account = score(icp, ["ind", "a", "b"], ["", "x", ""]);
  assert.equal(account.tier, "Not a fit");
  const next = Rules.nextTier(icp, account);
  assert.ok(next.options.length > 0);
  next.options.forEach((option) => assert.ok(option.items.some((item) => item.index === 0 && item.must)));
  // And a must-have that was checked and failed is in every set under either setting.
  for (const missing of Rules.MISSING) {
    const failed = Rules.nextTier(Object.assign({}, icp, { missing }), score(Object.assign({}, icp, { missing }), ["ind", "a", "b"], ["retail", "x", ""]));
    assert.ok(failed.options.length > 0, missing);
    failed.options.forEach((option) => assert.ok(option.items.some((item) => item.index === 0), missing));
  }
});

test("over a few thousand made-up profiles and accounts, the first set listed is a smallest set that really lifts the account, by trying every set", () => {
  // A small fixed generator, so the same cases run every time.
  let seed = 20261231;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  let checked = 0;
  let listed = 0;
  let skippedMust = 0;
  for (let round = 0; round < 4000; round++) {
    const count = 2 + Math.floor(rand() * 6);
    const headers = letters(count);
    const criteria = headers.map((column) => {
      const op = pick(["oneof", "oneof", "notblank"]);
      const role = pick(["score", "score", "score", "must", "must", "disqualify"]);
      return crit({ column, op, terms: op === "oneof" ? ["yes"] : [], role, weight: role === "disqualify" ? 0 : pick([0, 1, 2, 3, 5, 10, 40, 60]) });
    });
    const tiers = pick([{ a: 80, b: 60, c: 40 }, { a: 90, b: 50, c: 10 }, { a: 70, b: 65, c: 60 }, { a: 100, b: 99, c: 1 }]);
    const icp = icpOf(criteria, { missing: pick(Rules.MISSING), mustMode: pick(Rules.MUST_MODES), cap: pick([0, 39, 55, 79, 100]), tiers });
    const cells = criteria.map((criterion) => (criterion.op === "oneof" ? pick(["yes", "no", "no", "", ""]) : pick(["x", "", ""])));
    const account = score(icp, headers, cells);
    const next = Rules.nextTier(icp, account);
    if (next.kind === "top" || next.kind === "noscore") continue;
    assert.equal(next.partial, false);
    const target = Rules.tierRank(account.tier) - 1;
    // The cells with every disqualifier cleared, as the answer assumes, and the criteria that could be met.
    const base = cells.map((cell, index) => (criteria[index].role === "disqualify" ? (criteria[index].op === "oneof" ? "no" : "") : cell));
    const open = account.details.filter((detail) => detail.role !== "disqualify" && detail.outcome !== "met").map((detail) => detail.index);
    const lifted = (set) => {
      const changed = base.map((cell, index) => (set.includes(index) ? (criteria[index].op === "oneof" ? "yes" : "x") : cell));
      const real = score(icp, headers, changed);
      return { ok: real.tier !== "No score" && Rules.tierRank(real.tier) <= target, real };
    };
    let smallest = null;
    for (let bits = 0; bits < 1 << open.length; bits++) {
      const set = open.filter((index, at) => bits & (1 << at));
      if ((smallest === null || set.length < smallest) && lifted(set).ok) smallest = set.length;
    }
    const where = JSON.stringify({ round, icp, cells });
    checked++;
    if (next.kind === "none") {
      assert.equal(smallest, null, where);
      continue;
    }
    assert.notEqual(smallest, null, where);
    if (next.options.length === 0) {
      // Stopping the disqualifiers alone is enough.
      assert.equal(smallest, 0, where);
      continue;
    }
    listed++;
    assert.equal(next.options[0].items.length, smallest, where);
    next.options.forEach((option, at) => {
      const made = lifted(option.items.map((item) => item.index));
      assert.ok(made.ok, where);
      assert.deepEqual([made.real.score, made.real.tier], [option.score, option.tier], where);
      if (at > 0) assert.ok(option.items.length >= next.options[at - 1].items.length, where);
    });
    if (icp.missing === "skip" && account.details.some((detail) => detail.role === "must" && detail.outcome === "missing")) skippedMust++;
  }
  // The cases cover what they are meant to: many with a set listed, and many with a skipped must-have.
  assert.ok(checked > 2000, String(checked));
  assert.ok(listed > 1000, String(listed));
  assert.ok(skippedMust > 100, String(skippedMust));
});

// ---- Moving up a tier when two criteria read the same column ----

// The profile of the report: missing data skipped, two scored criteria on "emp", which is blank.
const sharedIcp = () =>
  icpOf(
    [
      crit({ column: "X", op: "contains", terms: ["a"], weight: 10 }),
      crit({ column: "emp", min: 50, max: 500, weight: 10 }),
      crit({ column: "emp", min: 1000, max: 5000, weight: 30 }),
      crit({ column: "Y", op: "contains", terms: ["b"], weight: 10 }),
    ],
    { missing: "skip", tiers: { a: 80, b: 60, c: 40 } }
  );
const SHARED_HEADERS = ["X", "emp", "Y"];

// The row with each value an option names put in its column, scored again.
function rescored(icp, headers, cells, option) {
  const heads = headers.slice();
  const row = cells.slice();
  option.values.forEach((entry) => {
    let at = heads.indexOf(entry.column);
    if (at === -1) {
      at = heads.length;
      heads.push(entry.column);
    }
    row[at] = entry.value;
  });
  return score(icp, heads, row);
}

test("filling a blank cell to meet one criterion counts the other criterion on that column too, so the score named is the score a rescore gives", () => {
  const icp = sharedIcp();
  const cells = ["a", "", "z"];
  const account = score(icp, SHARED_HEADERS, cells);
  assert.deepEqual([account.score, account.tier], [50, "C"]);
  // What really happens when emp is filled with 100: the other emp criterion is counted and not met.
  const real = score(icp, SHARED_HEADERS, ["a", "100", "z"]);
  assert.deepEqual([real.score, real.tier], [33, "Not a fit"]);
  assert.deepEqual(Rules.whatIf(icp, account.details, [1], false), { score: 33, tier: "Not a fit" });
  const next = Rules.nextTier(icp, account);
  assert.equal(next.to, "B");
  assert.deepEqual(next.lines, [
    "To reach tier B (a score of 60 or more), it would need any one of these:",
    "1 criterion: emp is between 1000 and 5000 (blank cell now). The score would be 67, tier B. Worked out with emp set to 1000: emp is between 50 and 500 would then be checked and not met.",
    "1 criterion: Y contains any of: b (not met now). The score would be 100, tier A.",
  ]);
  // Meeting the first emp criterion alone is not offered: it would lower the score.
  assert.ok(!next.options.some((option) => option.items.length === 1 && option.items[0].index === 1));
  assert.deepEqual(next.options.map((option) => option.values), [[{ column: "emp", value: "1000" }], [{ column: "Y", value: "b" }]]);
  next.options.forEach((option) => {
    const again = rescored(icp, SHARED_HEADERS, cells, option);
    assert.deepEqual([again.score, again.tier], [option.score, option.tier]);
  });
});

test("changing a cell to meet one criterion is worked out for every other criterion on that column, met or not", () => {
  const icp = Object.assign(sharedIcp(), { missing: "fail" });
  const cells = ["a", "100", "z"];
  const account = score(icp, SHARED_HEADERS, cells);
  assert.deepEqual([account.score, account.tier], [33, "Not a fit"]);
  const next = Rules.nextTier(icp, account);
  assert.equal(next.to, "C");
  assert.equal(next.lines[1], "1 criterion: emp is between 1000 and 5000 (not met now). The score would be 67, tier B. Worked out with emp set to 1000: emp is between 50 and 500 would no longer be met.");
  next.options.forEach((option) => {
    const again = rescored(icp, SHARED_HEADERS, cells, option);
    assert.deepEqual([again.score, again.tier], [option.score, option.tier]);
  });
});

test("a set that no one value can meet is not offered, and when nothing else gets there the page says why", () => {
  const icp = Object.assign(sharedIcp(), { missing: "fail", tiers: { a: 95, b: 92, c: 90 } });
  const account = score(icp, SHARED_HEADERS, ["a", "", "b"]);
  assert.deepEqual([account.score, account.tier], [33, "Not a fit"]);
  const next = Rules.nextTier(icp, account);
  assert.equal(next.kind, "none");
  assert.deepEqual(next.options, []);
  assert.deepEqual(next.lines, ["To reach tier C (a score of 90 or more): no set of criteria gets it there. Some of its criteria read the same column, and a value that meets one of them leaves another not met."]);
  // With ranges that overlap, one value meets both and the set is offered with that value.
  const overlap = icpOf(icp.criteria.map((criterion, index) => (index === 2 ? Object.assign({}, criterion, { min: 400, max: 5000 }) : criterion)), { missing: "fail", tiers: icp.tiers });
  const both = Rules.nextTier(overlap, score(overlap, SHARED_HEADERS, ["a", "", "b"]));
  assert.deepEqual(both.options.map((option) => [option.items.map((item) => item.index), option.score, option.tier, option.values]), [[[2, 1], 100, "A", [{ column: "emp", value: "500" }]]]);
});

test("a value that meets a criterion is chosen so that it does not match a disqualifier on the same column, when one exists", () => {
  const icp = icpOf(
    [
      crit({ column: "X", op: "contains", terms: ["a"], weight: 10 }),
      crit({ column: "emp", max: 100, weight: 30 }),
      crit({ column: "emp", max: 40, role: "disqualify", weight: 0 }),
    ],
    { missing: "fail" }
  );
  const cells = ["a", ""];
  const next = Rules.nextTier(icp, score(icp, ["X", "emp"], cells));
  assert.equal(next.options.length, 1);
  const again = rescored(icp, ["X", "emp"], cells, next.options[0]);
  assert.deepEqual([again.score, again.tier], [100, "A"]);
  assert.deepEqual([next.options[0].score, next.options[0].tier], [100, "A"]);
});

test("over a few thousand made-up profiles whose criteria share columns, every set listed gives exactly the score and tier it names when the cells are really changed", () => {
  let seed = 20270102;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const VALUES = ["", "", "", "a", "b", "ab", "c", "zz", "5", "10", "75", "100", "450", "600", "2000", "x1"];
  let options = 0;
  let shared = 0;
  let noted = 0;
  let added = 0;
  let cleared = 0;
  let unclear = 0;
  let none = 0;
  for (let round = 0; round < 6000; round++) {
    const headers = letters(1 + Math.floor(rand() * 3));
    // Criteria pick from few columns, so most profiles have two or more on one column. "q" is in no file.
    const criteria = Array.from({ length: 2 + Math.floor(rand() * 5) }, () => {
      const op = pick(["between", "between", "between", "oneof", "contains", "contains", "notcontains", "notblank"]);
      const role = pick(["score", "score", "score", "score", "must", "disqualify"]);
      const low = pick([null, 10, 50, 100, 500]);
      const high = pick([null, 10, 50, 100, 500, 1000]);
      const range = op !== "between" ? {} : low === null && high === null ? { min: 50 } : low !== null && high !== null && low > high ? { min: high, max: low } : { min: low, max: high };
      return crit(Object.assign({ column: rand() < 0.08 ? "q" : pick(headers), op, role, weight: role === "disqualify" ? 0 : pick([0, 1, 2, 3, 5, 10, 30, 40]), terms: op === "between" || op === "notblank" ? [] : pick([["a"], ["b"], ["a", "c"], ["ab"], ["10"]]) }, range));
    });
    const tiers = pick([{ a: 80, b: 60, c: 40 }, { a: 90, b: 50, c: 10 }, { a: 70, b: 65, c: 60 }, { a: 100, b: 99, c: 1 }]);
    const icp = icpOf(criteria, { missing: pick(Rules.MISSING), mustMode: pick(Rules.MUST_MODES), cap: pick([0, 39, 55, 79, 100]), tiers });
    const cells = headers.map(() => pick(VALUES));
    const account = score(icp, headers, cells);
    const next = Rules.nextTier(icp, account);
    const where = JSON.stringify({ round, icp, headers, cells });
    if (next.kind === "none") none++;
    if (next.kind !== "options") continue;
    assert.equal(next.partial, false, where);
    next.options.forEach((option) => {
      // The row with the values the option names.
      const heads = headers.slice();
      const row = cells.slice();
      option.values.forEach((entry) => {
        let at = heads.indexOf(entry.column);
        if (at === -1) {
          at = heads.length;
          heads.push(entry.column);
          added++;
        }
        row[at] = entry.value;
      });
      // The answer also assumes the disqualifiers matched now stop matching, with the other
      // checks on their column left as they are. On a column the option does not name, a value
      // that does just that is looked for. When there is none, the case is left out and counted.
      let possible = true;
      account.details.filter((detail) => detail.role === "disqualify" && detail.outcome === "met").forEach((blocker) => {
        const at = headers.indexOf(blocker.column);
        if (option.values.some((entry) => entry.column === blocker.column)) return;
        const same = account.details.filter((detail) => detail.column === blocker.column);
        const fits = VALUES.concat(["other", "7", "60", "99", "101", "5000"]).find((value) =>
          same.every((detail) => {
            const outcome = Rules.evaluate(icp.criteria[detail.index], value).outcome;
            return detail.role === "disqualify" && detail.outcome === "met" ? outcome !== "met" : outcome === detail.outcome;
          })
        );
        if (fits === undefined) possible = false;
        else row[at] = fits;
        cleared++;
      });
      if (!possible) {
        unclear++;
        return;
      }
      const real = score(icp, heads, row);
      assert.deepEqual([real.score, real.tier], [option.score, option.tier], where + " " + JSON.stringify(option));
      assert.ok(Rules.tierRank(real.tier) < Rules.tierRank(account.tier), where);
      // Every criterion of the set is met in the rescore, by the one value named for its column.
      option.items.forEach((item) => assert.equal(real.details.find((detail) => detail.index === item.index).outcome, "met", where));
      options++;
      const columns = option.items.map((item) => icp.criteria[item.index].column);
      if (icp.criteria.some((criterion, index) => columns.includes(criterion.column) && !option.items.some((item) => item.index === index))) shared++;
      if (option.notes.length > 0) noted++;
    });
  }
  // The cases cover what they are meant to.
  assert.ok(options > 2500, "options " + options);
  assert.ok(shared > 1200, "shared " + shared);
  assert.ok(noted > 400, "noted " + noted);
  assert.ok(added > 50, "added " + added);
  assert.ok(cleared > 100, "cleared " + cleared);
  assert.ok(unclear < cleared / 2, "unclear " + unclear);
  assert.ok(none > 20, "none " + none);
});

test("the README's words on two criteria on one column are what the page writes", () => {
  const readme = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "README.md"), "utf8");
  const icp = sharedIcp();
  icp.criteria[1].column = "employees";
  icp.criteria[2].column = "employees";
  const next = Rules.nextTier(icp, score(icp, ["X", "employees", "Y"], ["a", "", "z"]));
  const note = next.lines[1].slice(next.lines[1].indexOf("Worked out with"));
  assert.equal(note, "Worked out with employees set to 1000: employees is between 50 and 500 would then be checked and not met.");
  assert.ok(readme.includes('as in "' + note + '"'));
  assert.ok(readme.includes(`The page tries up to ${Rules.NEXT_VALUES} values for a column`));
});

test("in the example, where the one shared column holds a criterion and the disqualifier, every line reads as it always did and none names a value", () => {
  exampleResult.accounts.forEach((account) => {
    const next = Rules.nextTier(exampleIcp, account);
    next.lines.forEach((line) => assert.doesNotMatch(line, /Worked out with/));
    next.options.forEach((option) => assert.deepEqual(option.notes, []));
  });
});
