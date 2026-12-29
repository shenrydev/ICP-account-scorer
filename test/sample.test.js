// Tests for the made-up sample accounts and the example profile.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Sample = require("../sample.js");
const Csv = require("../csv.js");
const Rules = require("../rules.js");

const table = Csv.parse(Sample.TEXT);
const icp = Rules.normalizeIcp(Sample.ICP);
const result = Rules.scoreAll(icp, table);

test("the sample has 60 accounts and the eight columns the README names", () => {
  assert.equal(table.ok, true);
  assert.equal(table.rows.length, 60);
  assert.deepEqual(table.headers, ["company", "industry", "employees", "country", "annual revenue band", "tech used", "last funding year", "outcome"]);
});

test("the sample file in the repo holds the same rows as the built-in example", () => {
  const file = fs.readFileSync(path.join(__dirname, "..", "sample-accounts.csv"), "utf8").replace(/\r\n/g, "\n");
  assert.equal(file, Sample.TEXT);
});

test("every sample company has a different name", () => {
  const names = table.rows.map((row) => row[0]);
  assert.equal(new Set(names).size, 60);
  names.forEach((name) => assert.match(name, /^[A-Z][A-Za-z ]+$/));
});

test("the sample holds no web address, email address, phone number or formula", () => {
  assert.doesNotMatch(Sample.TEXT, /https?:|www\.|@|\.com\b|\d{3}[- ]\d{4}/);
  table.rows.forEach((row) => row.forEach((cell) => assert.doesNotMatch(cell, /^[=+\-@]/)));
});

test("the sample has gaps, as a real export does", () => {
  const blanks = table.rows.reduce((count, row) => count + row.filter((cell) => cell === "").length, 0);
  assert.equal(blanks, 25);
  assert.equal(table.rows.filter((row) => row[7] === "").length, 5);
  assert.equal(table.rows.filter((row) => row[2] === "about 200").length, 1);
});

test("the example profile is well formed and every criterion is finished", () => {
  assert.notEqual(icp, null);
  assert.equal(icp.criteria.length, 7);
  icp.criteria.forEach((criterion) => assert.equal(Rules.incompleteReason(criterion), ""));
  assert.deepEqual(icp.tiers, Rules.DEFAULT_TIERS);
});

test("the example profile uses every kind of check but one, and every kind of criterion", () => {
  assert.deepEqual([...new Set(icp.criteria.map((c) => c.op))].sort(), ["between", "contains", "notblank", "oneof"]);
  assert.deepEqual([...new Set(icp.criteria.map((c) => c.role))].sort(), ["disqualify", "must", "score"]);
});

test("the example scores 9 A, 9 B, 9 C and 33 Not a fit", () => {
  assert.deepEqual(result.counts, { A: 9, B: 9, C: 9, "Not a fit": 33, "No score": 0 });
  assert.equal(result.usable, 7);
  assert.equal(result.incomplete, 0);
  assert.deepEqual(result.notFound, []);
});

test("the example's best account meets every criterion", () => {
  const best = result.accounts[result.order[0]];
  assert.equal(table.rows[result.order[0]][0], "Yarrowgate Software");
  assert.equal(best.score, 100);
  assert.equal(best.metCount, 6);
  assert.equal(best.counted, 6);
});

test("the example's top five are in the order the README shows", () => {
  assert.deepEqual(
    result.order.slice(0, 5).map((row) => [table.rows[row][0], result.accounts[row].score]),
    [["Yarrowgate Software", 100], ["Marrowbrook Cloud", 92], ["Hazelmoth Apps", 92], ["Starlingcroft Software", 92], ["Sorrelbank Data Systems", 92]]
  );
});

test("the example's data coverage matches the README", () => {
  assert.deepEqual(
    result.coverage.map((entry) => [entry.column, entry.missing]),
    [["industry", 0], ["employees", 7], ["country", 3], ["tech used", 3], ["last funding year", 5], ["annual revenue band", 3]]
  );
  assert.equal(result.coverage[1].unreadable, 1);
});

test("the example has accounts ruled out by the must-have and by the disqualifier", () => {
  const failed = result.accounts.filter((a) => a.mustFailed.length > 0).length;
  const out = result.accounts.filter((a) => a.disqualified.length > 0).length;
  assert.equal(failed, 30);
  assert.equal(out, 4);
});

test("leaving missing values out of the math changes the example's counts", () => {
  const skip = Rules.scoreAll(Object.assign({}, icp, { missing: "skip" }), table);
  assert.deepEqual(skip.counts, { A: 10, B: 12, C: 6, "Not a fit": 32, "No score": 0 });
});

test("the sample file says its companies are invented and its numbers are not advice", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "sample.js"), "utf8").replace(/\s*\/\/\s*/g, " ");
  assert.match(source, /Every company here is invented/);
  assert.match(source, /not as advice/);
});
