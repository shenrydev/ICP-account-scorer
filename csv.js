// Reads and writes CSV text. No dependencies. Works in the browser and in Node.
// Pure text in, pure data out: no DOM and no network.
(function (root) {
  "use strict";

  var DELIMITERS = [",", ";", "\t", "|"];

  // The most this tool will take in one file. Past these, it says so plainly.
  var LIMITS = {
    bytes: 5 * 1024 * 1024,
    rows: 10000,
    columns: 60,
  };

  // Picks the delimiter that appears most often in the first line, ignoring quoted text.
  function detectDelimiter(text) {
    var counts = { ",": 0, ";": 0, "\t": 0, "|": 0 };
    var inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var char = text[i];
      if (char === '"') inQuotes = !inQuotes;
      else if (!inQuotes && (char === "\n" || char === "\r")) break;
      else if (!inQuotes && counts[char] !== undefined) counts[char]++;
    }
    var best = ",";
    DELIMITERS.forEach(function (delimiter) {
      if (counts[delimiter] > counts[best]) best = delimiter;
    });
    return best;
  }

  // Splits CSV text into rows of cells. Handles quoted cells, doubled quotes,
  // line breaks inside quotes, and both Windows and Unix line endings.
  function parseRows(text, delimiter, maxRows) {
    var rows = [];
    var row = [];
    var cell = "";
    var inQuotes = false;

    function endRow() {
      row.push(cell);
      cell = "";
      var blank = row.every(function (value) {
        return value.trim() === "";
      });
      if (!blank) rows.push(row);
      row = [];
    }

    for (var i = 0; i < text.length; i++) {
      var char = text[i];
      if (inQuotes) {
        if (char === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i++;
          } else inQuotes = false;
        } else cell += char;
      } else if (char === '"' && cell === "") inQuotes = true;
      else if (char === delimiter) {
        row.push(cell);
        cell = "";
      } else if (char === "\n" || char === "\r") {
        if (char === "\r" && text[i + 1] === "\n") i++;
        endRow();
        if (rows.length > maxRows) {
          rows.length = maxRows;
          return { rows: rows, truncated: true };
        }
      } else cell += char;
    }
    if (cell !== "" || row.length > 0) endRow();
    if (rows.length > maxRows) {
      rows.length = maxRows;
      return { rows: rows, truncated: true };
    }
    return { rows: rows, truncated: false };
  }

  // Turns the first row into unique, non-empty column names. A name that is
  // already taken gets " (2)", then " (3)", and so on until it is one that
  // no other column has, so a file that already holds "A (2)" cannot end up
  // with two columns of that name. Capitals do not make a name different.
  function cleanHeaders(first) {
    var taken = {};
    return first.map(function (raw, index) {
      var name = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").trim() || "Column " + (index + 1);
      if (name.length > 120) name = name.slice(0, 120);
      var unique = name;
      for (var n = 2; taken[" " + unique.toLowerCase()] === true; n++) unique = name + " (" + n + ")";
      taken[" " + unique.toLowerCase()] = true;
      return unique;
    });
  }

  // Returns { ok, headers, rows, delimiter, truncated } or { ok: false, message }.
  // `maxRows` counts data rows, not the header. A file with more rows than
  // that is cut at the limit and marked `truncated`.
  function parse(text, options) {
    var maxRows = (options && options.maxRows) || LIMITS.rows;
    var maxColumns = (options && options.maxColumns) || LIMITS.columns;
    var maxBytes = (options && options.maxBytes) || LIMITS.bytes;
    if (typeof text !== "string") return { ok: false, message: "That file could not be read as text." };
    if (text.length > maxBytes)
      return { ok: false, message: "That file is over " + Math.round(maxBytes / (1024 * 1024)) + " MB. Export fewer columns or fewer rows, then try again." };
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    if (text.indexOf("\u0000") !== -1)
      return { ok: false, message: "That does not look like a CSV file. Export it from your CRM or spreadsheet as CSV and try again." };

    var delimiter = detectDelimiter(text);
    var parsed = parseRows(text, delimiter, maxRows + 1);
    var all = parsed.rows;
    if (all.length === 0) return { ok: false, message: "That file is empty." };
    if (all.length === 1) return { ok: false, message: "That file has a header row but no accounts under it." };
    if (all[0].length > maxColumns)
      return { ok: false, message: "That file has " + all[0].length + " columns. The limit is " + maxColumns + ". Remove the columns you do not need and try again." };
    var headers = cleanHeaders(all[0]);
    var rows = all.slice(1).map(function (row) {
      var padded = row.slice(0, headers.length);
      while (padded.length < headers.length) padded.push("");
      return padded;
    });
    return { ok: true, headers: headers, rows: rows, delimiter: delimiter, truncated: parsed.truncated };
  }

  // Spreadsheet programs run a cell as a formula if it starts with one of these
  // characters. A leading apostrophe makes them treat it as plain text instead.
  // A real number cannot be a formula, so it is written as it is.
  function safeCell(value) {
    if (typeof value === "number" && isFinite(value)) return String(value);
    var text = value === null || value === undefined ? "" : String(value);
    // A signed number, or a phone number written as a plus sign with only
    // digits and spaces after it, such as "+1 555 010 0199", has nothing in
    // it that a spreadsheet could work out, so it is left as it is. A hyphen,
    // a dot or a bracket after the plus sign could be read as arithmetic,
    // as in "+1-555-123-4567", so such a cell gets the apostrophe.
    if (/^[+-]\d[\d,]*(\.\d+)?$/.test(text) || /^\+\d[\d ]*$/.test(text)) return text;
    return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  }

  function quote(text) {
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  // Writes rows as CSV text. Every cell goes through safeCell.
  function serialize(rows) {
    return rows
      .map(function (row) {
        return row
          .map(function (value) {
            return quote(safeCell(value));
          })
          .join(",");
      })
      .join("\r\n");
  }

  var api = { LIMITS: LIMITS, parse: parse, serialize: serialize, safeCell: safeCell, detectDelimiter: detectDelimiter };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerCsv = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
