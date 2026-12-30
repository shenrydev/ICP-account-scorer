// Tests for the link that carries a profile, with hostile input.
const test = require("node:test");
const assert = require("node:assert/strict");
const Share = require("../share.js");
const Rules = require("../rules.js");
const Sample = require("../sample.js");

const icp = Rules.normalizeIcp(Sample.ICP);
const decode = (text) => Share.decode(text, Rules.normalizeIcp);
const pack = (value) => "icp=" + Buffer.from(typeof value === "string" ? value : JSON.stringify(value), "utf8").toString("base64url");
const packed = () => [1, "n", "d", "fail", "notfit", 39, [80, 60, 40], [["employees", "between", "score", 1, 50, 500, []]]];

test("a profile survives a trip through a link", () => {
  assert.deepEqual(decode(Share.encode(icp)), icp);
  assert.deepEqual(decode("#" + Share.encode(icp)), icp);
});

test("a blank profile survives a trip through a link", () => {
  assert.deepEqual(decode(Share.encode(Rules.blankIcp())), Rules.blankIcp());
});

test("text in other scripts and symbols survives the trip", () => {
  const mine = Rules.normalizeIcp(Object.assign({}, icp, { name: "Kunden in Z\u00fcrich \u2603 \ud83d\ude80", description: "\u65e5\u672c\u306e\u4f1a\u793e\nline two" }));
  assert.deepEqual(decode(Share.encode(mine)), mine);
});

test("a link uses only letters, digits, dashes and underscores after the key", () => {
  assert.match(Share.encode(icp), /^icp=[A-Za-z0-9_-]+$/);
});

test("the example profile's link is under a thousand characters", () => {
  assert.equal(Share.encode(icp).length, 992);
});

test("a link holds the profile and nothing else", () => {
  const json = Buffer.from(Share.encode(icp).slice(4), "base64url").toString("utf8");
  const value = JSON.parse(json);
  assert.equal(value.length, 8);
  assert.equal(value[0], 1);
  assert.equal(value[1], icp.name);
  assert.equal(value[7].length, icp.criteria.length);
  // No account from the sample is in it.
  assert.doesNotMatch(json, /Yarrowgate|Marrowbrook|Quillfeather/);
});

test("encode is given a profile only, so it cannot hold accounts or a key", () => {
  assert.equal(Share.encode.length, 1);
  const withExtras = Object.assign({}, icp, { apiKey: "sk-test-not-a-real-key", rows: [["Secret Co"]] });
  const json = Buffer.from(Share.encode(withExtras).slice(4), "base64url").toString("utf8");
  assert.doesNotMatch(json, /sk-test|Secret Co/);
});

test("a well formed hand-made link is read", () => {
  const out = decode(pack(packed()));
  assert.equal(out.criteria[0].column, "employees");
  assert.equal(out.criteria[0].max, 500);
});

for (const [name, fragment] of [
  ["nothing", ""],
  ["a bare hash", "#"],
  ["an ordinary anchor", "#results"],
  ["another key", "#a=1210"],
  ["a script tag", "#<script>alert(1)</script>"],
  ["a script tag after the key", "#icp=<script>alert(1)</script>"],
  ["a javascript address", "#javascript:alert(1)"],
  ["text that is not base64", "#icp=!!!!"],
  ["base64 with padding and plus signs", "#icp=" + Buffer.from(JSON.stringify(packed())).toString("base64").replace(/[A-Za-z]/, "+") + "="],
  ["base64 of text that is not JSON", pack("not json")],
  ["base64 of bytes that are not UTF-8", "icp=" + Buffer.from([0xff, 0xfe, 0xfd, 0xfc]).toString("base64url")],
  ["a JSON object in place of the list", pack({ name: "x", criteria: [] })],
  ["a JSON string", pack('"icp"')],
  ["null", pack("null")],
  ["a list that is too short", pack(packed().slice(0, 7))],
  ["a list that is too long", pack(packed().concat([1]))],
  ["another version", pack([2].concat(packed().slice(1)))],
  ["cut-offs out of order", pack(Object.assign(packed(), { 6: [40, 60, 80] }))],
  ["cut-offs as text", pack(Object.assign(packed(), { 6: ["80", "60", "40"] }))],
  ["two cut-offs", pack(Object.assign(packed(), { 6: [80, 60] }))],
  ["criteria that are not a list", pack(Object.assign(packed(), { 7: "x" }))],
  ["a criterion that is an object", pack(Object.assign(packed(), { 7: [{ column: "x" }] }))],
  ["a criterion with a missing part", pack(Object.assign(packed(), { 7: [["employees", "between", "score", 1, 50, 500]] }))],
  ["an unknown check", pack(Object.assign(packed(), { 7: [["employees", "eval", "score", 1, 50, 500, []]] }))],
  ["a lowest number as text", pack(Object.assign(packed(), { 7: [["employees", "between", "score", 1, "50", 500, []]] }))],
  ["a weight as text", pack(Object.assign(packed(), { 7: [["employees", "between", "score", "1", 50, 500, []]] }))],
  ["a huge weight", pack(Object.assign(packed(), { 7: [["employees", "between", "score", 1e9, 50, 500, []]] }))],
  ["21 criteria", pack(Object.assign(packed(), { 7: Array.from({ length: 21 }, () => ["e", "notblank", "score", 1, null, null, []]) }))],
  ["a name that is an object", pack(Object.assign(packed(), { 1: { toString: "x" } }))],
  ["a description over the limit", pack(Object.assign(packed(), { 2: "x".repeat(1001) }))],
  ["a prototype key", "#__proto__[x]=1&constructor[prototype][y]=2"],
  ["a megabyte of text", "#icp=" + "A".repeat(1000000)],
  ["a link just over the length limit", "#icp=" + "A".repeat(12000)],
]) {
  test(`a link with ${name} is ignored`, () => assert.equal(decode(fragment), null));
}

test("anything that is not text is ignored", () => {
  for (const value of [null, undefined, 5, {}, ["icp=x"]]) assert.equal(decode(value), null);
});

test("without the checker from rules.js nothing is read", () => {
  assert.equal(Share.decode(Share.encode(icp)), null);
  assert.equal(Share.decode(Share.encode(icp), "normalize"), null);
});

test("a JSON list with a __proto__ key in it does not change any object", () => {
  const text = '[1,"n","d","fail","notfit",39,[80,60,40],[],{"__proto__":{"polluted":true}}]';
  assert.equal(decode(pack(text)), null);
  assert.equal({}.polluted, undefined);
});

test("markup in a name comes back as the same plain text, for the page to place as text", () => {
  const mine = Rules.normalizeIcp(Object.assign({}, icp, { name: "<img src=x onerror=alert(1)>" }));
  assert.equal(decode(Share.encode(mine)).name, "<img src=x onerror=alert(1)>");
});

// ---- A legal profile that is too long for a link ----

const longProfile = () =>
  Rules.normalizeIcp(
    Object.assign({}, icp, {
      criteria: Array.from({ length: 20 }, (unused, c) => ({
        column: "industry",
        op: "oneof",
        role: "score",
        weight: 1,
        min: null,
        max: null,
        terms: Array.from({ length: 40 }, (unused2, t) => "value number " + c + " of term " + t + " padded out"),
      })),
    })
  );

test("fits says whether decode would look at a fragment, by the same limit", () => {
  assert.equal(Share.fits("#" + Share.encode(icp)), true);
  assert.equal(Share.fits("#" + "a".repeat(Share.MAX_LENGTH - 1)), true);
  assert.equal(Share.fits("#" + "a".repeat(Share.MAX_LENGTH)), false);
  assert.equal(Share.fits(null), false);
  assert.equal(Share.fits(12), false);
});

test("a legal profile of 20 criteria with 40 values each is too long for a link, and fits says so", () => {
  const big = longProfile();
  assert.notEqual(big, null);
  const fragment = "#" + Share.encode(big);
  assert.ok(fragment.length > Share.MAX_LENGTH);
  assert.equal(decode(fragment), null);
  assert.equal(Share.fits(fragment), false);
});

test("every fragment that fits and was made by encode opens again", () => {
  for (let terms = 0; terms <= 40; terms += 4) {
    const profile = longProfile();
    profile.criteria.forEach((criterion) => (criterion.terms = criterion.terms.slice(0, terms)));
    profile.criteria.forEach((criterion) => terms === 0 && (criterion.op = "notblank"));
    const fragment = "#" + Share.encode(profile);
    assert.equal(decode(fragment) !== null, Share.fits(fragment), "terms " + terms);
  }
});
