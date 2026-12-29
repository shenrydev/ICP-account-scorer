// Tests for the profile file: what is written, and what is refused on the
// way back in. A file is hostile until it has passed every check.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Profile = require("../profile.js");
const Share = require("../share.js");
const Rules = require("../rules.js");
const Sample = require("../sample.js");

const icp = Rules.normalizeIcp(Sample.ICP);
const text = Profile.toText(icp);
const read = (value) => Profile.fromText(value, Rules.normalizeIcp);
// The saved example with one change made to the parsed object.
const changed = (edit) => {
  const packed = JSON.parse(text);
  edit(packed);
  return JSON.stringify(packed);
};
const NOT_PROFILE = "That file is not a profile saved by this tool. It was not loaded.";
const BAD_VALUE = "That profile file holds a value this tool does not accept, so none of it was loaded.";

test("a saved profile reads back as the same profile", () => {
  const back = read(text);
  assert.equal(back.ok, true);
  assert.deepEqual(back.icp, icp);
});

test("the file is plain JSON with a format name, a version and the profile, and nothing else", () => {
  const packed = JSON.parse(text);
  assert.deepEqual(Object.keys(packed), ["format", "version", "profile"]);
  assert.equal(packed.format, "icp-account-scorer-profile");
  assert.equal(packed.version, 1);
  assert.deepEqual(Object.keys(packed.profile), ["name", "description", "missing", "mustMode", "cap", "tiers", "criteria"]);
  assert.deepEqual(Object.keys(packed.profile.criteria[0]), ["column", "op", "role", "weight", "min", "max", "terms"]);
  assert.equal(packed.profile.criteria.length, 7);
  assert.ok(text.endsWith("}\n"));
  assert.equal(Profile.FILE_NAME, "icp-account-scorer-profile.json");
});

test("the file holds the profile only: anything else on the object is not copied", () => {
  const dirty = Object.assign({}, icp, { apiKey: "sk-test-not-a-real-key", rows: [["Acme"]], table: { headers: ["x"] } });
  dirty.criteria = icp.criteria.map((criterion) => Object.assign({ secret: "sk-test-not-a-real-key" }, criterion));
  const out = Profile.toText(dirty);
  assert.equal(out, text);
  assert.doesNotMatch(out, /sk-test|Acme|apiKey|rows|headers/);
  assert.equal(Profile.toText.length, 1);
});

test("the example's file holds no account from the sample", () => {
  Sample.TEXT.split("\n").slice(1).forEach((line) => {
    if (line !== "") assert.ok(!text.includes(line.split(",")[0]), line);
  });
});

test("a file and a link made from the same profile read back the same", () => {
  assert.deepEqual(read(text).icp, Share.decode(Share.encode(icp), Rules.normalizeIcp));
});

test("a blank profile, and one with odd but allowed text, survive the round trip", () => {
  assert.deepEqual(read(Profile.toText(Rules.blankIcp())).icp, Rules.blankIcp());
  const odd = Rules.normalizeIcp(Object.assign({}, icp, { name: "<b>\"mine\"</b> \u00e9\ud83d\ude80", description: "line one\nline two {\"x\":1}" }));
  odd.criteria[0].terms = ["a\"b", "__proto__", "</script>"];
  assert.deepEqual(read(Profile.toText(odd)).icp, odd);
});

test("the largest profile the page can build fits under the size cap", () => {
  const big = Rules.blankIcp();
  big.name = "\u20ac".repeat(Rules.LIMITS.name);
  big.description = "\u20ac".repeat(Rules.LIMITS.description);
  for (let c = 0; c < Rules.LIMITS.criteria; c++) {
    const terms = [];
    for (let t = 0; t < Rules.LIMITS.terms; t++) terms.push("\u20ac".repeat(Rules.LIMITS.text));
    big.criteria.push({ column: "\u20ac".repeat(Rules.LIMITS.text), op: "contains", role: "score", weight: 100, min: null, max: null, terms });
  }
  assert.notEqual(Rules.normalizeIcp(big), null);
  const out = Profile.toText(big);
  assert.ok(Buffer.byteLength(out, "utf8") < Profile.MAX_BYTES, String(Buffer.byteLength(out, "utf8")));
  assert.deepEqual(read(out).icp, big);
});

test("a byte order mark at the start and Windows line endings are fine", () => {
  assert.equal(read("\ufeff" + text).ok, true);
  assert.equal(read(text.replace(/\n/g, "\r\n")).ok, true);
});

test("text over the size cap is refused before it is parsed", () => {
  const big = '{"format":"icp-account-scorer-profile","pad":"' + "x".repeat(Profile.MAX_BYTES) + '"}';
  assert.deepEqual(read(big), { ok: false, message: "That file is over 512 KB, which is more than any profile this tool saves. It was not loaded." });
  assert.equal(Profile.MAX_BYTES, 512 * 1024);
  // Not JSON at all, so it could only have been refused on its length.
  assert.equal(read("x".repeat(Profile.MAX_BYTES + 1)).message, Profile.TOO_BIG);
});

for (const [name, value] of [
  ["nothing", ""],
  ["not text", null],
  ["a number", 5],
  ["an object in place of text", { format: "icp-account-scorer-profile" }],
  ["plain words", "hello there"],
  ["markup", "<script>alert(1)</script>"],
  ["a CSV file", Sample.TEXT],
  ["a shared link", Share.encode(icp)],
  ["JSON that is cut off", text.slice(0, 200)],
  ["a JSON list", "[1,2,3]"],
  ["JSON null", "null"],
  ["a JSON string", '"icp-account-scorer-profile"'],
  ["an empty object", "{}"],
  ["another tool's file", '{"format":"something-else","version":1,"profile":{}}'],
  ["a format that is not text", '{"format":["icp-account-scorer-profile"],"version":1,"profile":{}}'],
  ["no version", changed((p) => delete p.version)],
  ["no profile inside", changed((p) => delete p.profile)],
  ["version zero", changed((p) => (p.version = 0))],
  ["a version as text", changed((p) => (p.version = "1"))],
  ["an extra part at the top", changed((p) => (p.accounts = [["Acme"]]))],
  ["a key at the top", changed((p) => (p.apiKey = "sk-test-not-a-real-key"))],
  ["a prototype name at the top", text.replace('"format"', '"__proto__": {"polluted": true}, "format"')],
  ["very deep nesting", "[".repeat(200000) + "]".repeat(200000)],
]) {
  test(`${name} is not a profile file, and nothing is loaded`, () => {
    assert.deepEqual(read(value), { ok: false, message: NOT_PROFILE });
  });
}

test("a file from a newer format says so, and is not loaded", () => {
  for (const version of [2, 99, 1.5, 1e308]) {
    assert.deepEqual(read(changed((p) => (p.version = version))), { ok: false, message: "That profile was saved in a newer format than this page reads. It was not loaded." });
  }
});

for (const [name, edit] of [
  ["a profile that is a list", (p) => (p.profile = [])],
  ["a profile that is null", (p) => (p.profile = null)],
  ["a missing part", (p) => delete p.profile.cap],
  ["an extra part in the profile", (p) => (p.profile.accounts = [["Acme"]])],
  ["a key in the profile", (p) => (p.profile.apiKey = "sk-test-not-a-real-key")],
  ["a name that is too long", (p) => (p.profile.name = "x".repeat(81))],
  ["a name that is not text", (p) => (p.profile.name = { toString: "x" })],
  ["a description that is too long", (p) => (p.profile.description = "x".repeat(1001))],
  ["an unknown missing setting", (p) => (p.profile.missing = "ignore")],
  ["an unknown must-have setting", (p) => (p.profile.mustMode = "__proto__")],
  ["a cap above 100", (p) => (p.profile.cap = 101)],
  ["a cap as text", (p) => (p.profile.cap = "39")],
  ["cut-offs that do not go down", (p) => (p.profile.tiers = { a: 40, b: 60, c: 80 })],
  ["a cut-off as text", (p) => (p.profile.tiers.a = "80")],
  ["a cut-off that is not whole", (p) => (p.profile.tiers.a = 80.5)],
  ["cut-offs as a list", (p) => (p.profile.tiers = [80, 60, 40])],
  ["an extra cut-off", (p) => (p.profile.tiers.d = 10)],
  ["a missing cut-off", (p) => delete p.profile.tiers.c],
  ["criteria that are not a list", (p) => (p.profile.criteria = { 0: p.profile.criteria[0], length: 1 })],
  ["twenty-one criteria", (p) => (p.profile.criteria = Array(21).fill(p.profile.criteria[0]))],
  ["a criterion that is a list", (p) => (p.profile.criteria[0] = ["industry", "oneof", "must", 3, null, null, ["Software"]])],
  ["a criterion that is null", (p) => (p.profile.criteria[0] = null)],
  ["an extra part in a criterion", (p) => (p.profile.criteria[0].script = "alert(1)")],
  ["a criterion with a part missing", (p) => delete p.profile.criteria[0].terms],
  ["an unknown check", (p) => (p.profile.criteria[0].op = "regex")],
  ["an unknown kind", (p) => (p.profile.criteria[0].role = "boost")],
  ["a weight above 100", (p) => (p.profile.criteria[0].weight = 101)],
  ["a negative weight", (p) => (p.profile.criteria[0].weight = -1)],
  ["a weight as text", (p) => (p.profile.criteria[0].weight = "3")],
  ["a lowest number as text", (p) => (p.profile.criteria[1].min = "50")],
  ["a highest number as a list", (p) => (p.profile.criteria[1].max = [500])],
  ["a column name that is too long", (p) => (p.profile.criteria[0].column = "x".repeat(121))],
  ["a column name that is not text", (p) => (p.profile.criteria[0].column = 7)],
  ["values that are not a list", (p) => (p.profile.criteria[0].terms = "Software")],
  ["forty-one values", (p) => (p.profile.criteria[0].terms = Array(41).fill("x"))],
  ["a value that is not text", (p) => (p.profile.criteria[0].terms = ["Software", { x: 1 }])],
  ["an empty value", (p) => (p.profile.criteria[0].terms = ["Software", ""])],
  ["a value that is too long", (p) => (p.profile.criteria[0].terms = ["x".repeat(121)])],
]) {
  test(`a profile file with ${name} is refused whole`, () => {
    assert.deepEqual(read(changed(edit)), { ok: false, message: BAD_VALUE });
  });
}

test("a number too large to be one, or a prototype name inside the profile, is refused", () => {
  assert.equal(read(text.replace('"weight": 3', '"weight": 1e999')).ok, false);
  assert.deepEqual(read(text.replace('"name"', '"__proto__": {"polluted": true}, "name"')), { ok: false, message: BAD_VALUE });
  assert.deepEqual(read(text.replace('"column"', '"__proto__": {"polluted": true}, "column"')), { ok: false, message: BAD_VALUE });
  assert.deepEqual(read(text.replace('"column"', '"constructor": {"prototype": {"polluted": true}}, "column"')), { ok: false, message: BAD_VALUE });
  assert.equal({}.polluted, undefined);
});

test("when a name is given twice the last one counts, and it is still checked", () => {
  assert.equal(read(text.replace('"cap": 39', '"cap": 500, "cap": 39')).ok, true);
  assert.equal(read(text.replace('"cap": 39', '"cap": 39, "cap": 500')).ok, false);
});

test("the messages are fixed text and never repeat what the file held", () => {
  const hostile = changed((p) => (p.profile.name = "<img src=x onerror=alert(1)>".repeat(5)));
  const out = read(hostile);
  assert.equal(out.ok, false);
  assert.doesNotMatch(out.message, /img|onerror/);
  assert.deepEqual(Object.keys(out), ["ok", "message"]);
});

test("markup in a name short enough to pass comes back as the same plain text", () => {
  const out = read(changed((p) => (p.profile.name = "<img src=x onerror=alert(1)>")));
  assert.equal(out.ok, true);
  assert.equal(out.icp.name, "<img src=x onerror=alert(1)>");
});

test("control characters in the name are turned into spaces, as they are for a link", () => {
  const out = read(changed((p) => (p.profile.name = "a\u0000b\u2028c")));
  assert.equal(out.icp.name, "a b c");
});

test("without the checking function nothing is read", () => {
  assert.equal(Profile.fromText(text).ok, false);
  assert.equal(Profile.fromText(text, "normalizeIcp").ok, false);
});

test("the profile file code touches no page, sends nothing and runs no text as code", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "profile.js"), "utf8");
  assert.doesNotMatch(source, /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|XMLHttpRequest|WebSocket|sendBeacon|localStorage|\beval\b|new Function/);
  assert.equal(source.match(/JSON\.parse\(/g).length, 1);
  const code = source.replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /apiKey|rows|table|accounts/i);
});
