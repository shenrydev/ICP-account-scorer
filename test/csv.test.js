// Tests for reading CSV text and for writing it safely.
const test = require("node:test");
const assert = require("node:assert/strict");
const Csv = require("../csv.js");

test("a plain file becomes headers and rows", () => {
  const out = Csv.parse("company,employees\nAlder Works,120\nBirch Pay,45\n");
  assert.equal(out.ok, true);
  assert.deepEqual(out.headers, ["company", "employees"]);
  assert.deepEqual(out.rows, [["Alder Works", "120"], ["Birch Pay", "45"]]);
  assert.equal(out.truncated, false);
});

test("Windows and Unix line endings give the same rows", () => {
  const unix = Csv.parse("a,b\n1,2\n3,4\n");
  const windows = Csv.parse("a,b\r\n1,2\r\n3,4\r\n");
  const old = Csv.parse("a,b\r1,2\r3,4\r");
  assert.deepEqual(windows.rows, unix.rows);
  assert.deepEqual(old.rows, unix.rows);
});

test("quoted cells keep commas, quotes and line breaks", () => {
  const out = Csv.parse('name,note\n"Cedar, Inc.","said ""hi""\nand left"\n');
  assert.deepEqual(out.rows, [["Cedar, Inc.", 'said "hi"\nand left']]);
});

for (const [name, delimiter] of [["semicolons", ";"], ["tabs", "\t"], ["pipes", "|"]]) {
  test(`a file that uses ${name} is split on them`, () => {
    const out = Csv.parse(["company", "country"].join(delimiter) + "\n" + ["Dune Co", "Canada"].join(delimiter) + "\n");
    assert.equal(out.delimiter, delimiter);
    assert.deepEqual(out.rows, [["Dune Co", "Canada"]]);
  });
}

test("a byte order mark at the start is dropped", () => {
  assert.deepEqual(Csv.parse("\ufeffcompany\nElm Co\n").headers, ["company"]);
});

test("blank lines are skipped and short rows are padded", () => {
  const out = Csv.parse("a,b,c\n\n1\n , ,\n2,3,4,5\n");
  assert.deepEqual(out.rows, [["1", "", ""], ["2", "3", "4"]]);
});

test("blank and repeated column names are made unique", () => {
  const out = Csv.parse("name,,Name,name\n1,2,3,4\n");
  assert.deepEqual(out.headers, ["name", "Column 2", "Name (2)", "name (3)"]);
});

test("a repeated name never lands on a name the file already has", () => {
  assert.deepEqual(Csv.parse("A,A,A (2)\n1,2,3\n").headers, ["A", "A (2)", "A (2) (2)"]);
  assert.deepEqual(Csv.parse("A (2),A,A\n1,2,3\n").headers, ["A (2)", "A", "A (3)"]);
  assert.deepEqual(Csv.parse("a,A (2),A,a (3),A\n1,2,3,4,5\n").headers, ["a", "A (2)", "A (3)", "a (3) (2)", "A (4)"]);
  assert.deepEqual(Csv.parse(",Column 1,Column 1\n1,2,3\n").headers, ["Column 1", "Column 1 (2)", "Column 1 (3)"]);
});

test("every set of column names comes out unique, whatever the file holds", () => {
  const pool = ["A", "a", "A (2)", "a (2)", "A (3)", "", " ", "Column 1", "Column 2", "A (2) (2)", "x".repeat(130), "x".repeat(120) + " (2)"];
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
  for (let round = 0; round < 300; round++) {
    const names = Array.from({ length: 2 + (next() % 9) }, () => pool[next() % pool.length]);
    const out = Csv.parse(names.map((name) => '"' + name + '"').join(",") + "\n" + names.map(() => "1").join(",") + "\n");
    assert.equal(out.ok, true);
    const folded = out.headers.map((name) => name.toLowerCase());
    assert.equal(new Set(folded).size, folded.length, JSON.stringify(names) + " gave " + JSON.stringify(out.headers));
    out.headers.forEach((name) => assert.notEqual(name.trim(), ""));
  }
});

test("a column called __proto__ or constructor is an ordinary column", () => {
  const out = Csv.parse("__proto__,constructor,toString\n1,2,3\n");
  assert.deepEqual(out.headers, ["__proto__", "constructor", "toString"]);
});

for (const [name, text, message] of [
  ["an empty file", "", /empty/],
  ["only blank lines", "\n\n  \n", /empty/],
  ["a header with no rows", "company,employees\n", /no accounts/],
  ["a binary file", "PK\u0000\u0003", /does not look like a CSV/],
]) {
  test(`${name} is refused with a plain message`, () => {
    const out = Csv.parse(text);
    assert.equal(out.ok, false);
    assert.match(out.message, message);
  });
}

test("anything that is not text is refused", () => {
  for (const value of [null, undefined, 5, {}, []]) assert.equal(Csv.parse(value).ok, false);
});

test("a file over the size limit is refused before it is read", () => {
  const out = Csv.parse("a\n" + "x".repeat(50), { maxBytes: 20 });
  assert.equal(out.ok, false);
  assert.match(out.message, /over/);
});

test("a file with more rows than the limit is cut and says so", () => {
  const out = Csv.parse("a\n1\n2\n3\n4\n5\n", { maxRows: 3 });
  assert.equal(out.ok, true);
  assert.equal(out.truncated, true);
  assert.deepEqual(out.rows, [["1"], ["2"], ["3"]]);
});

test("a file with exactly the limit is not marked as cut", () => {
  const out = Csv.parse("a\n1\n2\n3\n", { maxRows: 3 });
  assert.equal(out.truncated, false);
  assert.equal(out.rows.length, 3);
});

test("a file with too many columns is refused", () => {
  const out = Csv.parse("a,b,c,d\n1,2,3,4\n", { maxColumns: 3 });
  assert.equal(out.ok, false);
  assert.match(out.message, /4 columns\. The limit is 3/);
});

test("the stated limits are 5 MB, 10,000 rows and 60 columns", () => {
  assert.deepEqual(Csv.LIMITS, { bytes: 5 * 1024 * 1024, rows: 10000, columns: 60 });
});

for (const cell of ["=1+1", "+cmd|' /C calc'!A0", "-2+3", "@SUM(A1)", "\t=1", "\r=1", '=HYPERLINK("http://bad.example","x")']) {
  test(`a cell that starts a formula is made plain text: ${JSON.stringify(cell)}`, () => {
    assert.equal(Csv.safeCell(cell), "'" + cell);
  });
}

for (const cell of ["Alder Works", "120", "-5", "+12.5", "-1,200", "+1 555 010 0199", "$10M to $50M", "a=b", ""]) {
  test(`an ordinary cell is left alone: ${JSON.stringify(cell)}`, () => {
    assert.equal(Csv.safeCell(cell), cell);
  });
}

test("numbers are written as they are, and nothing as an empty cell", () => {
  assert.equal(Csv.safeCell(92), "92");
  assert.equal(Csv.safeCell(-3), "-3");
  assert.equal(Csv.safeCell(null), "");
  assert.equal(Csv.safeCell(undefined), "");
  assert.equal(Csv.safeCell(Infinity), "Infinity");
});

test("writing quotes cells with commas, quotes and line breaks, and joins rows with CRLF", () => {
  assert.equal(Csv.serialize([["a", "b,c"], ['say "hi"', "x\ny"]]), 'a,"b,c"\r\n"say ""hi""","x\ny"');
});

test("writing neutralizes every cell, in every position", () => {
  const text = Csv.serialize([["=1", "ok"], ["ok", "@x"]]);
  assert.equal(text, "'=1,ok\r\nok,'@x");
});

test("what is written can be read back", () => {
  const rows = [["company", "note"], ["Fir, Ltd", 'a "b"\nc'], ["Gum Co", ""]];
  const back = Csv.parse(Csv.serialize(rows));
  assert.deepEqual([back.headers].concat(back.rows), rows);
});

// ---- A cell that starts with a plus sign ----

for (const cell of ["+1-555-123-4567", "+1-1", "+1-555 010 0199", "+1 555-010-0199", "+1 (555) 010-0199", "+1 (555) 010 0199", "+44 (0)20 7946 0000", "+1.555.010.0199", "+1 555 010 0199 -1", "+1\t2", "+1\n2", "+1 555 010 0199x", "+ 1 555", "+"]) {
  test(`a cell that starts with a plus sign and holds more than digits and spaces is made plain text: ${JSON.stringify(cell)}`, () => {
    assert.equal(Csv.safeCell(cell), "'" + cell);
    // It comes back out of the file as text that starts with the apostrophe, so a spreadsheet has nothing to work out.
    assert.equal(Csv.parse("a\n" + Csv.serialize([[cell]])).rows[0][0].charAt(0), "'");
  });
}

for (const cell of ["+1 555 010 0199", "+15550100199", "+44 20 7946 0000", "+1", "+12.5", "-1,200", "+1,200.50"]) {
  test(`a phone number of digits and spaces after a plus sign, or a plain signed number, is still left alone: ${JSON.stringify(cell)}`, () => {
    assert.equal(Csv.safeCell(cell), cell);
  });
}
