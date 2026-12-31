// The change between two runs: sets the scores on the page now beside the
// scores in a scored CSV this tool wrote earlier, account by account.
// Pure data in, pure data out: no DOM and no network. The earlier file is
// only ever read as text in cells. Nothing in it is run. A value from it is
// used as a name only in a list that has no inherited names, and always
// with a space put in front of it.
(function (root) {
  "use strict";

  // The two columns this tool adds that the comparison reads.
  var SCORE_NAME = "ICP score";
  var TIER_NAME = "ICP tier";
  // A scored file has the original columns plus the added ones, so it may
  // be wider than a file of accounts is allowed to be.
  var MAX_COLUMNS = 80;
  // The most changes the page lists. The download lists every one.
  var SHOWN = 100;
  var FILE_NAME = "icp-account-scorer-changes.csv";
  var HEADERS = ["Matched on", "Account", "Change", "Earlier score", "Earlier tier", "Score now", "Tier now", "Score change"];

  // Column names that usually hold an identifier, most specific first.
  var ID_WORDS = ["account id", "accountid", "record id", "crm id", "company id", "account number", "id", "domain", "website"];

  // "No score" is not a tier below the others: an account with nothing to
  // check has no tier at all. So a move to or from it is a kind of its
  // own, and is never called a tier up or a tier down.
  var KINDS = ["up", "down", "nowScored", "noLongerScored", "score", "added", "gone"];
  var KIND_LABELS = { up: "Tier up", down: "Tier down", nowScored: "Now scored", noLongerScored: "No longer scored", score: "Score changed, same tier", added: "New", gone: "Missing" };

  var NOTE =
    "This sets the scores saved in the earlier file beside the scores on the page now. A change can come from the account's data, from an edit to the profile, or from both. " +
    "The earlier file does not hold the profile it was scored with, so the page cannot say which.";

  // Lower case, with every run of anything that is not a letter or a digit
  // turned into one space, for comparing column names.
  function plain(text) {
    return String(text === null || text === undefined ? "" : text)
      .toLowerCase()
      .replace(/[^a-z0-9\u00c0-\uffff]+/g, " ")
      .trim();
  }

  // The download puts an apostrophe in front of a cell a spreadsheet could
  // run as a formula. It is taken off again here, so "-Acme" in the file of
  // accounts and "'-Acme" in the earlier download are the same account.
  function unguard(text) {
    return /^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
  }

  function cellText(value) {
    return unguard(String(value === null || value === undefined ? "" : value))
      .replace(/\s+/g, " ")
      .trim();
  }

  // What two cells are matched on: the text without regard to capitals or
  // extra spaces.
  function fold(value) {
    return cellText(value).toLowerCase();
  }

  // The last column with a name, or the name followed by " (2)" and so on.
  // The added columns come after the file's own, and an added name the file
  // already used was numbered, so the last one is the one this tool wrote.
  function findAdded(headers, name) {
    var found = -1;
    var wanted = name.toLowerCase();
    headers.forEach(function (header, index) {
      var text = String(header).toLowerCase();
      if (text === wanted || (text.indexOf(wanted + " (") === 0 && /^ \(\d+\)$/.test(text.slice(wanted.length)))) found = index;
    });
    return found;
  }

  // The position of the column of `headers` with the same name as `wanted`,
  // or -1. The same text first, then the same text without regard to
  // capitals and punctuation.
  function findColumn(headers, wanted) {
    var i;
    for (i = 0; i < headers.length; i++) if (headers[i] === wanted) return i;
    var target = plain(wanted);
    if (target === "") return -1;
    for (i = 0; i < headers.length; i++) if (plain(headers[i]) === target) return i;
    return -1;
  }

  // Checks a parsed file, from parse in csv.js, and finds the two columns.
  // Returns { ok, headers, rows, scoreIndex, tierIndex, truncated } or
  // { ok: false, message }. The message repeats nothing from the file.
  function readEarlier(parsed) {
    if (!parsed || parsed.ok !== true) return { ok: false, message: parsed && typeof parsed.message === "string" ? parsed.message : "That file could not be read." };
    var scoreIndex = findAdded(parsed.headers, SCORE_NAME);
    var tierIndex = findAdded(parsed.headers, TIER_NAME);
    if (scoreIndex === -1 || tierIndex === -1)
      return {
        ok: false,
        message: "That file has no \"" + SCORE_NAME + "\" and \"" + TIER_NAME + "\" columns, so it is not a scored CSV from this tool. Use a file saved with \"Download scored CSV\".",
      };
    return { ok: true, headers: parsed.headers, rows: parsed.rows, scoreIndex: scoreIndex, tierIndex: tierIndex, truncated: parsed.truncated === true };
  }

  // The column of the file on the page to match on, as a first guess: one
  // that looks like an identifier and is in both files, or else the account
  // name column if the earlier file has it too. -1 when there is none.
  function guessKey(headers, earlierHeaders, nameIndex) {
    for (var w = 0; w < ID_WORDS.length; w++) {
      for (var i = 0; i < headers.length; i++) {
        if (plain(headers[i]) === ID_WORDS[w] && findColumn(earlierHeaders, headers[i]) !== -1) return i;
      }
    }
    if (nameIndex >= 0 && nameIndex < headers.length && findColumn(earlierHeaders, headers[nameIndex]) !== -1) return nameIndex;
    for (var j = 0; j < headers.length; j++) if (findColumn(earlierHeaders, headers[j]) !== -1) return j;
    return -1;
  }

  // An earlier score: a whole number from 0 to 100, null for a blank cell
  // (an account with no score), or undefined for anything else.
  function readScore(value) {
    var text = cellText(value);
    if (text === "") return null;
    if (!/^\d{1,3}$/.test(text) || Number(text) > 100) return undefined;
    return Number(text);
  }

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  // Counts how often each matching value is in a list of rows.
  function tally(rows, index) {
    var seen = Object.create(null);
    rows.forEach(function (cells) {
      var value = " " + fold(cells[index]);
      seen[value] = (seen[value] || 0) + 1;
    });
    return seen;
  }

  // `input` holds
  //   table      { headers, rows } on the page now
  //   result     what scoreAll in rules.js returns for it
  //   nameIndex  the position of the account name column, or -1
  //   keyIndex   the position of the column to match on
  //   earlier    what readEarlier returns
  //   tiers      the tier names in order, best first
  //   noScore    the name of the tier of an account with no score
  // Returns { ok: false, message } when the two files cannot be matched.
  // Otherwise
  //   counts  how many accounts moved up a tier, moved down, changed score
  //           within a tier, did not change, are new or are missing, and
  //           how many were left out and why
  //   rows    every change, tier moves first, then the largest score moves
  //   lines   the counts in plain words
  function compare(input) {
    var table = input.table;
    var earlier = input.earlier;
    var names = input.tiers.concat([input.noScore]);
    if (!table || !earlier || earlier.ok !== true) return { ok: false, message: "Pick an earlier scored CSV first." };
    if (!(input.keyIndex >= 0 && input.keyIndex < table.headers.length)) return { ok: false, message: "Pick the column to match accounts on." };
    var keyName = table.headers[input.keyIndex];
    var earlierKey = findColumn(earlier.headers, keyName);
    if (earlierKey === -1 || earlierKey === earlier.scoreIndex || earlierKey === earlier.tierIndex)
      return { ok: false, message: "The earlier file has no column with the same name as the one picked to match on. Pick a column that is in both files." };
    var earlierName = input.nameIndex >= 0 && input.nameIndex < table.headers.length ? findColumn(earlier.headers, table.headers[input.nameIndex]) : -1;

    var counts = { up: 0, down: 0, score: 0, same: 0, added: 0, gone: 0, blankNow: 0, blankEarlier: 0, repeatedNow: 0, repeatedEarlier: 0, unreadable: 0, blockedNow: 0, nowScored: 0, noLongerScored: 0 };
    var nowSeen = tally(table.rows, input.keyIndex);
    var earlierSeen = tally(earlier.rows, earlierKey);

    // The earlier accounts that can be matched, by their matching value.
    var before = Object.create(null);
    var unreadable = Object.create(null);
    earlier.rows.forEach(function (cells) {
      var folded = fold(cells[earlierKey]);
      if (folded === "") {
        counts.blankEarlier++;
        return;
      }
      var value = " " + folded;
      if (earlierSeen[value] > 1) {
        counts.repeatedEarlier++;
        return;
      }
      var score = readScore(cells[earlier.scoreIndex]);
      var tier = cellText(cells[earlier.tierIndex]);
      if (score === undefined || names.indexOf(tier) === -1 || (score === null) !== (tier === input.noScore)) {
        counts.unreadable++;
        unreadable[value] = true;
        return;
      }
      before[value] = { score: score, tier: tier, key: cellText(cells[earlierKey]), name: earlierName === -1 ? "" : cellText(cells[earlierName]), matched: false };
    });

    var rows = [];
    table.rows.forEach(function (cells, row) {
      var folded = fold(cells[input.keyIndex]);
      if (folded === "") {
        counts.blankNow++;
        return;
      }
      var value = " " + folded;
      if (nowSeen[value] > 1) {
        counts.repeatedNow++;
        return;
      }
      // An account whose value is repeated or unreadable in the earlier file
      // cannot be compared, and is not called new either.
      if (earlierSeen[value] > 1 || unreadable[value] === true) {
        counts.blockedNow++;
        return;
      }
      var account = input.result.accounts[row];
      var key = cellText(cells[input.keyIndex]);
      var name = input.nameIndex >= 0 ? cellText(cells[input.nameIndex]) : "";
      var was = before[value];
      if (was === undefined) {
        counts.added++;
        rows.push({ kind: "added", row: row, key: key, name: name, beforeScore: null, beforeTier: "", score: account.score, tier: account.tier, delta: null });
        return;
      }
      was.matched = true;
      var move = names.indexOf(was.tier) - names.indexOf(account.tier);
      var delta = was.score === null || account.score === null ? null : account.score - was.score;
      var kind =
        was.tier === input.noScore && account.tier !== input.noScore
          ? "nowScored"
          : was.tier !== input.noScore && account.tier === input.noScore
            ? "noLongerScored"
            : move > 0
              ? "up"
              : move < 0
                ? "down"
                : was.score !== account.score
                  ? "score"
                  : "same";
      counts[kind]++;
      if (kind !== "same") rows.push({ kind: kind, row: row, key: key, name: name, beforeScore: was.score, beforeTier: was.tier, score: account.score, tier: account.tier, delta: delta });
    });
    Object.keys(before).forEach(function (value) {
      var was = before[value];
      // An account that is in the file now, but could not be matched because
      // its value is repeated there, is not called missing.
      if (was.matched || nowSeen[value] > 0) return;
      counts.gone++;
      rows.push({ kind: "gone", row: -1, key: was.key, name: was.name, beforeScore: was.score, beforeTier: was.tier, score: null, tier: "", delta: null });
    });

    // Tier moves first, then accounts scored now and no longer scored, then
    // score moves, then new, then missing. Within a
    // kind the largest move in score comes first, then the order of the file.
    rows.forEach(function (entry, at) {
      entry.at = at;
    });
    rows.sort(function (a, b) {
      var byKind = KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind);
      if (byKind !== 0) return byKind;
      var bySize = Math.abs(b.delta === null ? 0 : b.delta) - Math.abs(a.delta === null ? 0 : a.delta);
      return bySize !== 0 ? bySize : a.at - b.at;
    });
    rows.forEach(function (entry) {
      delete entry.at;
      entry.what = KIND_LABELS[entry.kind];
    });

    var compared = counts.up + counts.down + counts.score + counts.same + counts.nowScored + counts.noLongerScored;
    var lines = [
      "Matched on the column \"" + keyName.slice(0, 60) + "\". " + plural(compared, "account is", "accounts are") + " in both files: " +
        counts.up + " moved up a tier, " + counts.down + " moved down a tier, " + counts.score + " changed score within a tier and " + counts.same + " did not change. " +
        (counts.nowScored + counts.noLongerScored > 0
          ? plural(counts.nowScored, "account", "accounts") + " had no score and " + (counts.nowScored === 1 ? "is" : "are") + " scored now, and " +
            plural(counts.noLongerScored, "account", "accounts") + " had a score and " + (counts.noLongerScored === 1 ? "has" : "have") + " none now. "
          : "") +
        plural(counts.added, "account is", "accounts are") + " new, and " + plural(counts.gone, "account", "accounts") + " from the earlier file " + (counts.gone === 1 ? "is" : "are") + " missing now.",
    ];
    var left = [];
    if (counts.blankNow > 0) left.push(counts.blankNow + " now with a blank cell in that column");
    if (counts.blankEarlier > 0) left.push(counts.blankEarlier + " in the earlier file with a blank cell in that column");
    if (counts.repeatedNow > 0) left.push(counts.repeatedNow + " now whose value is in more than one row");
    if (counts.blockedNow > 0) left.push(counts.blockedNow + " now whose row in the earlier file is repeated or cannot be read");
    if (counts.repeatedEarlier > 0) left.push(counts.repeatedEarlier + " in the earlier file whose value is in more than one row");
    if (counts.unreadable > 0) left.push(counts.unreadable + " in the earlier file whose score or tier is not one this tool writes");
    if (left.length > 0) lines.push("Left out, because they cannot be matched one to one: " + left.join("; ") + ".");
    if (earlier.truncated) lines.push("The earlier file was cut at its first 10,000 accounts, so an account past that point may show as new.");
    return { ok: true, keyName: keyName, counts: counts, compared: compared, rows: rows, lines: lines, note: NOTE };
  }

  // The rows of the download: a header, then every change. Every cell is
  // text or a number, and the writer in csv.js makes formula cells safe.
  function buildCsvRows(comparison) {
    var out = [HEADERS.slice()];
    comparison.rows.forEach(function (entry) {
      out.push([
        entry.key,
        entry.name,
        entry.what,
        entry.beforeScore === null ? "" : entry.beforeScore,
        entry.beforeTier,
        entry.score === null ? "" : entry.score,
        entry.tier,
        entry.delta === null ? "" : entry.delta,
      ]);
    });
    return out;
  }

  // A change in score as words for the page: "+12", "-5" or "".
  function deltaText(delta) {
    return delta === null ? "" : delta > 0 ? "+" + delta : String(delta);
  }

  var api = {
    SCORE_NAME: SCORE_NAME,
    TIER_NAME: TIER_NAME,
    MAX_COLUMNS: MAX_COLUMNS,
    SHOWN: SHOWN,
    FILE_NAME: FILE_NAME,
    HEADERS: HEADERS,
    KINDS: KINDS,
    KIND_LABELS: KIND_LABELS,
    NOTE: NOTE,
    unguard: unguard,
    fold: fold,
    findAdded: findAdded,
    findColumn: findColumn,
    readEarlier: readEarlier,
    guessKey: guessKey,
    readScore: readScore,
    compare: compare,
    buildCsvRows: buildCsvRows,
    deltaText: deltaText,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerCompare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
