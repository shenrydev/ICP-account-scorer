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

// ---- The README's figures for the missing data report and the suggested weights ----

test("the README's missing data table and suggested weights are what a real run of the example gives", () => {
  const Backtest = require("../backtest.js");
  const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8");
  const report = Rules.missingReport(result);
  assert.ok(readme.includes(`${report.affected} of ${report.total} accounts have at least one criterion that could not be checked, ${report.checks} checks in all.`));
  report.criteria.forEach((row) => {
    const line = `| ${row.label}${row.role === "disqualify" ? " (disqualifier)" : ""} | ${row.missing} of ${row.total} | ${row.nocolumn} | ${row.blank} | ${row.unreadable} |`;
    assert.ok(readme.includes(line), line);
  });
  const options = { tiers: Rules.TIERS, noScore: Rules.NO_SCORE };
  const backtest = Backtest.run(result, table, 7, ["won"], ["lost"], options);
  const out = Backtest.suggestWeights(backtest, icp.criteria.map((criterion) => criterion.weight), { circular: [] });
  assert.ok(readme.includes(`from its ${out.decided} accounts with an outcome (${out.won} won and ${out.lost} lost). The largest gap is ${out.top} points and the largest weight in use is ${out.scale}:`));
  out.rows.filter((row) => row.kind === "compared").forEach((row) => {
    const line = `| ${row.label} | ${row.current} | ${row.suggested} | ${row.math} |`;
    assert.ok(readme.includes(line), line);
  });
  assert.ok(readme.includes("| annual revenue band is not blank | 1 | 1 (kept) | 3 accounts did not meet it, fewer than 5 |"));
  // What pressing the button leads to.
  const fitted = Rules.normalizeIcp(Sample.ICP);
  out.rows.forEach((row) => (fitted.criteria[row.index].weight = row.suggested));
  const rescored = Rules.scoreAll(fitted, table);
  const after = Backtest.run(rescored, table, 7, ["won"], ["lost"], options);
  const c = rescored.counts;
  assert.ok(readme.includes(`the tiers become ${c.A} A, ${c.B} B, ${c.C} C and ${c["Not a fit"]} Not a fit, and tier A goes from ${backtest.tiers[0].won} won of ${backtest.tiers[0].decided} (${backtest.tiers[0].rate}%) to ${after.tiers[0].won} won of ${after.tiers[0].decided} (${after.tiers[0].rate}%)`));
  assert.ok(readme.includes(`fitted to these same ${out.decided} accounts, and the smallest group compared has ${out.smallest} accounts, where one account moves the win rate by about ${Math.round(100 / out.smallest)} points`));
  assert.ok(readme.includes(`under ${Backtest.SUGGEST_MIN} accounts with an outcome, or under ${Backtest.SUGGEST_MIN_SIDE} won or ${Backtest.SUGGEST_MIN_SIDE} lost`));
});

// ---- The README's figures for the holdout check, moving up a tier and the change between two runs ----

test("the README's holdout table, move up a tier counts and comparison counts are what a real run of the example gives", () => {
  const Backtest = require("../backtest.js");
  const Compare = require("../compare.js");
  const Report = require("../report.js");
  const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8");
  const options = { tiers: Rules.TIERS, noScore: Rules.NO_SCORE, circular: false };
  const weights = icp.criteria.map((criterion) => criterion.weight);
  const rescore = (list) => Rules.scoreAll(Rules.withWeights(icp, list), table);
  const input = { result, table, index: 7, won: ["won"], lost: ["lost"], options, weights, circular: [], share: Backtest.HOLDOUT.share, seed: Backtest.HOLDOUT.seed, rescore };
  const out = Backtest.holdout(input);
  assert.ok(readme.includes(`with ${out.share}% held back and seed ${out.seed}. The fit part is ${out.fit.decided} accounts (${out.fit.won} won and ${out.fit.lost} lost) and the test part is ${out.test.decided} accounts (${out.test.won} won and ${out.test.lost} lost):`));
  out.tiers.forEach((row) => {
    const line = `| ${row.tier} | ${row.testNow} | ${row.testFitted} | ${row.allNow} | ${row.allFitted} |`;
    assert.ok(readme.includes(line), line);
  });
  out.weights.forEach((row) => {
    const kept = row.kind === "compared" ? "" : " (kept)";
    const line = `| ${row.label} | ${row.current} | ${row.all}${kept} | ${row.suggested}${kept} |`;
    assert.ok(readme.includes(line), line);
  });
  const top = out.tiers[0].groups;
  assert.ok(readme.includes(`the test part has ${top[0].decided} tier A accounts with the weights in use and ${top[1].decided} with the fitted weights, both under ${Backtest.MIN_GROUP}`));
  assert.ok(readme.includes(`With ${out.fit.decided + out.test.decided} accounts with an outcome, the example is too small`));
  const refused = [10, 20, 40, 50].filter((share) => !Backtest.holdout(Object.assign({}, input, { share })).ok);
  assert.deepEqual(refused, [10, 20, 40, 50]);
  assert.ok(readme.includes("A share of 10%, 20%, 40% or 50% is refused for the example"));
  assert.ok(readme.includes(`The fit part needs at least ${Backtest.SUGGEST_MIN} accounts with an outcome, with at least ${Backtest.SUGGEST_MIN_SIDE} won and ${Backtest.SUGGEST_MIN_SIDE} lost. The test part needs at least ${Backtest.HOLDOUT.minTest}, with at least ${Backtest.MIN_GROUP} won and ${Backtest.MIN_GROUP} lost.`));
  assert.ok(readme.includes(`The share is a whole percent from ${Backtest.HOLDOUT.minShare} to ${Backtest.HOLDOUT.maxShare} and starts at ${Backtest.HOLDOUT.share}. The seed is a whole number from 0 to ${Backtest.HOLDOUT.maxSeed} and starts at ${Backtest.HOLDOUT.seed}.`));

  // Moving up a tier.
  let top9 = 0, below = 0, one = 0, must = 0, blocked = 0, alone = 0;
  result.accounts.forEach((account) => {
    const next = Rules.nextTier(icp, account);
    if (next.kind === "top") return void top9++;
    below++;
    if (next.blockers.length > 0) blocked++;
    if (next.options.length === 0) return void alone++;
    if (next.options[0].items.length === 1) one++;
    if (next.options[0].items.length === 1 && next.options[0].items[0].must) must++;
  });
  assert.ok(readme.includes(`${top9} accounts are in tier A already. Of the other ${below}, ${one} are one criterion from the next tier, and for ${must} of those the criterion is the must-have. ${blocked} match the disqualifier and would first have to stop matching it, which for ${alone} of them is enough on its own.`));
  const row = table.rows.findIndex((cells) => cells[0] === "Kestrelwood Data Systems");
  const kestrel = Rules.nextTier(icp, result.accounts[row]);
  assert.ok(readme.includes(`Kestrelwood Data Systems, at ${result.accounts[row].score} in tier ${kestrel.from}, would reach tier ${kestrel.to} with either of two criteria: "${kestrel.options[0].items[0].label}" (the score would be ${kestrel.options[0].score}) or "${kestrel.options[1].items[0].label}" (the score would be ${kestrel.options[1].score}).`));
  assert.ok(readme.includes(`Up to ${Rules.NEXT_OPTIONS} sets are listed`));
  assert.ok(readme.includes(`The search stops after ${Rules.NEXT_BUDGET.toLocaleString("en-US")} sets for one account.`));

  // The change between two runs: the example's scored CSV against the example with the suggested weights in use.
  const missing = Rules.missingReport(result);
  const csv = Csv.serialize(Report.buildCsvRows(result, { icp, table, nameIndex: 0, ai: [], backtest: null, missing }));
  const earlier = Compare.readEarlier(Csv.parse(csv, { maxColumns: Compare.MAX_COLUMNS }));
  const suggestion = Backtest.suggestWeights(Backtest.run(result, table, 7, ["won"], ["lost"], options), weights, { circular: [] });
  const after = weights.slice();
  suggestion.rows.forEach((entry) => (after[entry.index] = entry.suggested));
  const compared = Compare.compare({ table, result: rescore(after), nameIndex: 0, keyIndex: Compare.guessKey(table.headers, earlier.headers, 0), earlier, tiers: Rules.TIERS, noScore: Rules.NO_SCORE });
  const c = compared.counts;
  assert.ok(readme.includes(`All ${compared.compared} accounts match on the company column: ${c.up} moved up a tier, ${c.down} moved down a tier, ${c.score} changed score within a tier and ${c.same} did not change. None is new or missing.`));
  assert.deepEqual([c.added, c.gone], [0, 0]);
  assert.ok(readme.includes("`" + Compare.FILE_NAME + "` has these columns: " + Compare.HEADERS.join(", ") + "."));
  assert.ok(readme.includes(`up to 5 MB, ${Compare.MAX_COLUMNS} columns and 10,000 accounts, and the page lists the first ${Compare.SHOWN} changes`));
});
