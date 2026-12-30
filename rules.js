// The scoring rules: what an ideal customer profile (ICP) is, how one account
// is checked against it, and how the score, the tier and the reasons are
// worked out. Pure data in, pure data out: no DOM and no network.
(function (root) {
  "use strict";

  // The five checks a criterion can make on one column.
  var OPS = ["between", "oneof", "contains", "notcontains", "notblank"];
  var OP_LABELS = {
    between: "is between (numbers)",
    oneof: "is one of",
    contains: "contains any of",
    notcontains: "contains none of",
    notblank: "is not blank",
  };

  // What a criterion is for.
  //   score       counts toward the score by its weight
  //   must        counts toward the score, and failing it limits the result
  //   disqualify  outside the score: an account that matches is Not a fit
  var ROLES = ["score", "must", "disqualify"];
  var ROLE_LABELS = { score: "Scored", must: "Must have", disqualify: "Disqualify if true" };

  // What a blank cell does to a criterion that needs it.
  //   fail  the criterion counts as not met
  //   skip  the criterion is left out of that account's math
  var MISSING = ["fail", "skip"];

  // What failing a must-have does.
  //   notfit  the account is Not a fit
  //   cap     the score cannot go above `cap`
  var MUST_MODES = ["notfit", "cap"];

  // Why a criterion could not be checked for an account.
  //   nocolumn    the file has no column for it
  //   blank       the cell is blank
  //   unreadable  the cell holds text where a number is needed
  var MISSING_REASONS = ["nocolumn", "blank", "unreadable"];
  var MISSING_REASON_LABELS = { nocolumn: "column not mapped", blank: "blank cell", unreadable: "unreadable value" };

  var TIERS = ["A", "B", "C", "Not a fit"];
  var NO_SCORE = "No score";

  // Example cut-offs. They are a starting point to replace, not a standard.
  var DEFAULT_TIERS = { a: 80, b: 60, c: 40 };
  var DEFAULT_CAP = 39;

  var LIMITS = {
    criteria: 20,
    terms: 40,
    text: 120,
    name: 80,
    description: 1000,
    weight: 100,
  };

  // Words that commonly head a column, grouped by what the column holds.
  // Used to guess the account name column and to match a profile's column
  // names to a file whose headers are worded differently.
  var SYNONYMS = {
    name: ["company", "company name", "account", "account name", "name", "organization", "organisation", "business name"],
    industry: ["industry", "sector", "vertical"],
    employees: ["employees", "employee count", "number of employees", "no of employees", "headcount", "staff", "company size"],
    country: ["country", "hq country", "headquarters country", "billing country"],
    revenue: ["annual revenue band", "annual revenue", "revenue band", "revenue"],
    tech: ["tech used", "technologies", "tech stack", "technology", "tools used"],
    funding: ["last funding year", "funding year", "last funded", "year of last funding"],
    website: ["website", "domain", "url"],
  };

  function own(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function isPlain(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  // Lower case, with every run of anything that is not a letter or a digit
  // turned into one space. "Employee_Count " and "employee count" are equal.
  function plain(text) {
    return String(text === null || text === undefined ? "" : text)
      .toLowerCase()
      .replace(/[^a-z0-9\u00c0-\uffff]+/g, " ")
      .trim();
  }

  // Lower case with spaces collapsed, for comparing cell values.
  function fold(text) {
    return String(text === null || text === undefined ? "" : text)
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function isBlank(value) {
    return value === null || value === undefined || String(value).trim() === "";
  }

  // Reads a number the way people type one: "1,200", "$4.5M", "250k", "40%",
  // "-3". Returns null for a blank, for text, and for anything too large to
  // be a real number.
  function parseNumber(value) {
    if (typeof value === "number") return isFinite(value) ? value : null;
    if (typeof value !== "string") return null;
    var text = value.trim();
    if (text === "" || text.length > 40) return null;
    var match = /^([+-])?\s*[$\u20ac\u00a3]?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*([kmb])?\s*%?$/i.exec(text);
    if (!match) return null;
    var number = Number(match[2].replace(/,/g, "") + (match[3] || ""));
    var unit = (match[4] || "").toLowerCase();
    if (unit === "k") number *= 1e3;
    else if (unit === "m") number *= 1e6;
    else if (unit === "b") number *= 1e9;
    if (match[1] === "-") number = -number;
    return isFinite(number) ? number : null;
  }

  // A short text value with control characters turned into spaces, or null
  // when it is not text or is too long.
  function cleanText(value, limit) {
    if (typeof value !== "string") return null;
    var text = value.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    return text.length <= limit ? text : null;
  }

  // A number or null, from a number, a typed number, a blank or null.
  // Returns undefined when it is none of those.
  function bound(value) {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "number") return isFinite(value) ? value : undefined;
    if (typeof value === "string") {
      if (value.trim() === "") return null;
      var number = parseNumber(value);
      return number === null ? undefined : number;
    }
    return undefined;
  }

  // Splits typed text such as "Software, Fintech; Health" into terms.
  function splitTerms(text) {
    return String(text === null || text === undefined ? "" : text)
      .split(/[,;\n]/)
      .map(function (term) {
        return term.replace(/\s+/g, " ").trim();
      })
      .filter(function (term) {
        return term !== "";
      });
  }

  // A fresh criterion for the editor.
  function blankCriterion(column) {
    return { column: typeof column === "string" ? column : "", op: "between", role: "score", weight: 1, min: null, max: null, terms: [] };
  }

  // Checks one criterion from outside (a shared link, the example) and
  // returns a clean copy, or null when anything about it is off.
  function normalizeCriterion(raw) {
    if (!isPlain(raw)) return null;
    var column = cleanText(own(raw, "column") ? raw.column : null, LIMITS.text);
    if (column === null) return null;
    var op = own(raw, "op") ? raw.op : null;
    var role = own(raw, "role") ? raw.role : null;
    if (OPS.indexOf(op) === -1 || ROLES.indexOf(role) === -1) return null;
    var weight = own(raw, "weight") ? raw.weight : null;
    if (typeof weight !== "number" || !isFinite(weight) || weight < 0 || weight > LIMITS.weight) return null;
    var min = bound(own(raw, "min") ? raw.min : null);
    var max = bound(own(raw, "max") ? raw.max : null);
    if (min === undefined || max === undefined) return null;
    var list = own(raw, "terms") ? raw.terms : [];
    if (!Array.isArray(list) || list.length > LIMITS.terms) return null;
    var terms = [];
    for (var i = 0; i < list.length; i++) {
      var term = cleanText(list[i], LIMITS.text);
      if (term === null || term === "") return null;
      terms.push(term);
    }
    return { column: column, op: op, role: role, weight: weight, min: min, max: max, terms: terms };
  }

  // Three whole numbers from 0 to 100 that go down: A above B above C.
  // Returns null when they are not.
  function normalizeTiers(raw) {
    if (!isPlain(raw)) return null;
    var out = {};
    var keys = ["a", "b", "c"];
    for (var i = 0; i < keys.length; i++) {
      var value = own(raw, keys[i]) ? raw[keys[i]] : null;
      if (typeof value === "string" && /^\s*\d{1,3}\s*$/.test(value)) value = Number(value);
      if (typeof value !== "number" || !isFinite(value) || Math.round(value) !== value || value < 0 || value > 100) return null;
      out[keys[i]] = value;
    }
    return out.a > out.b && out.b > out.c ? out : null;
  }

  // A fresh, empty profile.
  function blankIcp() {
    return {
      name: "",
      description: "",
      missing: "fail",
      mustMode: "notfit",
      cap: DEFAULT_CAP,
      tiers: { a: DEFAULT_TIERS.a, b: DEFAULT_TIERS.b, c: DEFAULT_TIERS.c },
      criteria: [],
    };
  }

  // Checks a whole profile from outside and returns a clean copy, or null
  // when anything about it is off. Nothing is repaired: a profile is either
  // well formed or refused whole.
  function normalizeIcp(raw) {
    if (!isPlain(raw)) return null;
    var name = cleanText(own(raw, "name") ? raw.name : "", LIMITS.name);
    var description = own(raw, "description") ? raw.description : "";
    if (name === null || typeof description !== "string") return null;
    description = description.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u0085\u2028\u2029]+/g, " ");
    if (description.length > LIMITS.description) return null;
    var missing = own(raw, "missing") ? raw.missing : null;
    var mustMode = own(raw, "mustMode") ? raw.mustMode : null;
    if (MISSING.indexOf(missing) === -1 || MUST_MODES.indexOf(mustMode) === -1) return null;
    var cap = own(raw, "cap") ? raw.cap : null;
    if (typeof cap !== "number" || !isFinite(cap) || Math.round(cap) !== cap || cap < 0 || cap > 100) return null;
    var tiers = normalizeTiers(own(raw, "tiers") ? raw.tiers : null);
    if (tiers === null) return null;
    var list = own(raw, "criteria") ? raw.criteria : null;
    if (!Array.isArray(list) || list.length > LIMITS.criteria) return null;
    var criteria = [];
    for (var i = 0; i < list.length; i++) {
      var criterion = normalizeCriterion(list[i]);
      if (criterion === null) return null;
      criteria.push(criterion);
    }
    return { name: name, description: description, missing: missing, mustMode: mustMode, cap: cap, tiers: tiers, criteria: criteria };
  }

  // Why a criterion cannot be used yet, or "" when it can.
  function incompleteReason(criterion) {
    if (!criterion || isBlank(criterion.column)) return "Pick a column.";
    if (criterion.op === "between") {
      if (criterion.min === null && criterion.max === null) return "Add a lowest or a highest number.";
      if (criterion.min !== null && criterion.max !== null && criterion.min > criterion.max) return "The lowest number is above the highest.";
      return "";
    }
    if (criterion.op === "notblank") return "";
    return criterion.terms.length === 0 ? "Add at least one value." : "";
  }

  function numberText(value) {
    return String(value);
  }

  // One criterion in plain words, such as "employees is between 50 and 500".
  function describe(criterion) {
    var column = criterion.column || "(no column)";
    if (criterion.op === "between") {
      if (criterion.min !== null && criterion.max !== null) return column + " is between " + numberText(criterion.min) + " and " + numberText(criterion.max);
      if (criterion.min !== null) return column + " is at least " + numberText(criterion.min);
      if (criterion.max !== null) return column + " is at most " + numberText(criterion.max);
      return column + " is between (no numbers yet)";
    }
    if (criterion.op === "notblank") return column + " is not blank";
    var words = criterion.op === "oneof" ? " is one of: " : criterion.op === "contains" ? " contains any of: " : " contains none of: ";
    return column + words + (criterion.terms.length ? criterion.terms.join(", ") : "(no values yet)");
  }

  // The whole profile in plain words, one line for each criterion that can
  // be used. This is the text shown in the summary and sent to a model.
  function describeIcp(icp) {
    var lines = [];
    icp.criteria.forEach(function (criterion) {
      if (incompleteReason(criterion) !== "") return;
      var note =
        criterion.role === "disqualify"
          ? "disqualifies the account"
          : (criterion.role === "must" ? "must have, " : "") + "weight " + numberText(criterion.weight);
      lines.push(describe(criterion) + " (" + note + ")");
    });
    return lines;
  }

  // Checks one cell against one criterion.
  // Returns "met", "notmet" or "missing". A cell that should hold a number
  // and does not is "missing" with `unreadable` set.
  function evaluate(criterion, value) {
    var blank = isBlank(value);
    if (criterion.op === "notblank") return { outcome: blank ? "notmet" : "met", unreadable: false };
    if (blank) return { outcome: "missing", unreadable: false };
    if (criterion.op === "between") {
      var number = parseNumber(typeof value === "number" ? value : String(value));
      if (number === null) return { outcome: "missing", unreadable: true };
      var ok = (criterion.min === null || number >= criterion.min) && (criterion.max === null || number <= criterion.max);
      return { outcome: ok ? "met" : "notmet", unreadable: false };
    }
    var cell = fold(value);
    var hit = false;
    for (var i = 0; i < criterion.terms.length; i++) {
      var term = fold(criterion.terms[i]);
      if (term === "") continue;
      if (criterion.op === "oneof" ? cell === term : cell.indexOf(term) !== -1) {
        hit = true;
        break;
      }
    }
    if (criterion.op === "notcontains") return { outcome: hit ? "notmet" : "met", unreadable: false };
    return { outcome: hit ? "met" : "notmet", unreadable: false };
  }

  function tierFor(score, tiers) {
    if (score === null) return NO_SCORE;
    if (score >= tiers.a) return "A";
    if (score >= tiers.b) return "B";
    if (score >= tiers.c) return "C";
    return "Not a fit";
  }

  // Finds the header a column name refers to: the same text, then the same
  // text ignoring case and punctuation, then a header that means the same
  // thing ("Headcount" for "employees"). Returns its position or -1.
  function matchHeader(headers, wanted) {
    if (typeof wanted !== "string" || wanted.trim() === "") return -1;
    var i;
    for (i = 0; i < headers.length; i++) if (headers[i] === wanted) return i;
    var target = plain(wanted);
    if (target === "") return -1;
    for (i = 0; i < headers.length; i++) if (plain(headers[i]) === target) return i;
    var kinds = Object.keys(SYNONYMS);
    for (var k = 0; k < kinds.length; k++) {
      if (SYNONYMS[kinds[k]].indexOf(target) === -1) continue;
      for (var s = 0; s < SYNONYMS[kinds[k]].length; s++) {
        for (i = 0; i < headers.length; i++) if (plain(headers[i]) === SYNONYMS[kinds[k]][s]) return i;
      }
    }
    return -1;
  }

  // Guesses which header holds each kind of value. Returns the header text
  // or null for each kind in SYNONYMS.
  function guessColumns(headers) {
    var out = {};
    Object.keys(SYNONYMS).forEach(function (kind) {
      var found = null;
      var words = SYNONYMS[kind];
      for (var s = 0; s < words.length && found === null; s++) {
        for (var i = 0; i < headers.length; i++) {
          if (plain(headers[i]) === words[s]) {
            found = headers[i];
            break;
          }
        }
      }
      out[kind] = found;
    });
    return out;
  }

  // Looks at up to 200 filled cells of a column and says whether it holds
  // numbers, plus the values seen most often, for the editor's hints.
  function profileColumn(rows, index) {
    var filled = 0;
    var numeric = 0;
    var counts = Object.create(null);
    var order = [];
    for (var r = 0; r < rows.length && filled < 200; r++) {
      var value = rows[r][index];
      if (isBlank(value)) continue;
      filled++;
      if (parseNumber(String(value)) !== null) numeric++;
      var key = fold(value);
      if (key.length > LIMITS.text) continue;
      if (counts[key] === undefined) {
        counts[key] = { text: String(value).replace(/\s+/g, " ").trim(), count: 0 };
        order.push(key);
      }
      counts[key].count++;
    }
    var values = order
      .map(function (key) {
        return counts[key];
      })
      .sort(function (a, b) {
        return b.count - a.count;
      });
    return {
      filled: filled,
      numeric: filled > 0 && numeric / filled >= 0.8,
      distinct: values.length,
      values: values.slice(0, 12).map(function (entry) {
        return entry.text;
      }),
    };
  }

  // Scores one account. `columns` holds, for each criterion, the position of
  // its column in the row, or -1 when the file has no such column.
  function scoreAccount(icp, row, columns) {
    var total = 0;
    var earned = 0;
    var counted = 0;
    var metCount = 0;
    var details = [];
    var met = [];
    var notMet = [];
    var missing = [];
    var mustFailed = [];
    var disqualified = [];

    icp.criteria.forEach(function (criterion, index) {
      if (incompleteReason(criterion) !== "") return;
      var position = columns[index];
      var has = position >= 0;
      var value = has && row[position] !== undefined && row[position] !== null ? String(row[position]) : "";
      var result = has ? evaluate(criterion, value) : { outcome: "missing", unreadable: false };
      var label = describe(criterion);
      // Why a criterion could not be checked: the file has no such column,
      // the cell is blank, or the cell holds text where a number is needed.
      var reason = result.outcome !== "missing" ? "" : !has ? "nocolumn" : result.unreadable ? "unreadable" : "blank";
      var detail = { index: index, label: label, column: criterion.column, role: criterion.role, weight: criterion.weight, outcome: result.outcome, unreadable: result.unreadable, reason: reason, value: value, counted: false };
      details.push(detail);

      if (result.outcome === "missing" && missing.indexOf(criterion.column) === -1) missing.push(criterion.column);

      if (criterion.role === "disqualify") {
        // Outside the score. Only a clear match disqualifies; a blank cannot.
        if (result.outcome === "met") disqualified.push(label);
        return;
      }
      if (result.outcome === "missing" && icp.missing === "skip") return;

      detail.counted = true;
      counted++;
      total += criterion.weight;
      if (result.outcome === "met") {
        earned += criterion.weight;
        metCount++;
        met.push(label);
      } else {
        notMet.push(label);
        if (criterion.role === "must") mustFailed.push(label);
      }
    });

    var raw = total > 0 ? Math.round((100 * earned) / total) : null;
    var score = raw;
    var tier;
    var capped = false;
    if (disqualified.length > 0) {
      score = 0;
      tier = "Not a fit";
    } else if (mustFailed.length > 0) {
      var limit = icp.mustMode === "cap" ? icp.cap : Math.max(0, icp.tiers.c - 1);
      var base = raw === null ? 0 : raw;
      score = Math.min(base, limit);
      capped = score < base;
      tier = icp.mustMode === "cap" ? tierFor(score, icp.tiers) : "Not a fit";
    } else tier = tierFor(score, icp.tiers);

    return {
      score: score,
      raw: raw,
      tier: tier,
      capped: capped,
      counted: counted,
      metCount: metCount,
      met: met,
      notMet: notMet,
      missing: missing,
      mustFailed: mustFailed,
      disqualified: disqualified,
      details: details,
    };
  }

  // Where a tier sits when accounts are put in order.
  function tierRank(tier) {
    var index = TIERS.indexOf(tier);
    return index === -1 ? TIERS.length : index;
  }

  // Scores every account in a table of { headers, rows }.
  function scoreAll(icp, table) {
    var headers = table && Array.isArray(table.headers) ? table.headers : [];
    var rows = table && Array.isArray(table.rows) ? table.rows : [];
    var columns = icp.criteria.map(function (criterion) {
      return matchHeader(headers, criterion.column);
    });
    var usable = 0;
    var incomplete = 0;
    var notFound = [];
    icp.criteria.forEach(function (criterion, index) {
      if (incompleteReason(criterion) !== "") {
        incomplete++;
        return;
      }
      usable++;
      if (columns[index] === -1 && notFound.indexOf(criterion.column) === -1) notFound.push(criterion.column);
    });

    var counts = { A: 0, B: 0, C: 0, "Not a fit": 0 };
    counts[NO_SCORE] = 0;
    var accounts = rows.map(function (row, index) {
      var result = scoreAccount(icp, row, columns);
      result.row = index;
      counts[result.tier]++;
      return result;
    });

    // How many accounts lacked each column the profile uses.
    var coverage = [];
    var seen = [];
    icp.criteria.forEach(function (criterion, index) {
      if (incompleteReason(criterion) !== "" || seen.indexOf(criterion.column) !== -1) return;
      seen.push(criterion.column);
      var position = columns[index];
      var numeric = icp.criteria.some(function (other) {
        return other.column === criterion.column && other.op === "between" && incompleteReason(other) === "";
      });
      var blank = 0;
      var unreadable = 0;
      rows.forEach(function (row) {
        var value = position >= 0 ? row[position] : "";
        if (isBlank(value)) blank++;
        else if (numeric && parseNumber(String(value)) === null) unreadable++;
      });
      coverage.push({ column: criterion.column, found: position >= 0, header: position >= 0 ? headers[position] : null, blank: blank, unreadable: unreadable, missing: blank + unreadable, total: rows.length });
    });

    // Best first: by tier, then by score, then in the order of the file.
    var order = accounts
      .map(function (account, index) {
        return index;
      })
      .sort(function (x, y) {
        var a = accounts[x];
        var b = accounts[y];
        var byTier = tierRank(a.tier) - tierRank(b.tier);
        if (byTier !== 0) return byTier;
        var byScore = (b.score === null ? -1 : b.score) - (a.score === null ? -1 : a.score);
        return byScore !== 0 ? byScore : x - y;
      });

    return { accounts: accounts, counts: counts, coverage: coverage, order: order, usable: usable, incomplete: incomplete, notFound: notFound, total: rows.length };
  }

  // The missing data report. For each criterion in use: how many accounts
  // could not be checked on it, split by why. For each account: which
  // criteria could not be checked, and why. `result` is what scoreAll
  // returns. It only counts what scoring already found, so the two can
  // never disagree.
  //   criteria  [{ index, label, column, role, nocolumn, blank, unreadable, missing, total }]
  //   accounts  one list for each row: [{ index, label, reason, why, counted }]
  //   affected  how many accounts have at least one entry
  //   checks    how many account and criterion pairs could not be checked
  function missingReport(result) {
    var accounts = result && Array.isArray(result.accounts) ? result.accounts : [];
    var criteria = [];
    var slots = [];
    var affected = 0;
    var checks = 0;
    var rows = accounts.map(function (account) {
      var skipped = [];
      account.details.forEach(function (detail) {
        var at = slots.indexOf(detail.index);
        if (at === -1) {
          at = slots.length;
          slots.push(detail.index);
          criteria.push({ index: detail.index, label: detail.label, column: detail.column, role: detail.role, nocolumn: 0, blank: 0, unreadable: 0, missing: 0, total: accounts.length });
        }
        if (detail.outcome !== "missing" || MISSING_REASONS.indexOf(detail.reason) === -1) return;
        criteria[at][detail.reason]++;
        criteria[at].missing++;
        checks++;
        skipped.push({ index: detail.index, label: detail.label, reason: detail.reason, why: MISSING_REASON_LABELS[detail.reason], counted: detail.counted });
      });
      if (skipped.length > 0) affected++;
      return skipped;
    });
    criteria.sort(function (a, b) {
      return a.index - b.index;
    });
    return { criteria: criteria, accounts: rows, affected: affected, checks: checks, total: accounts.length };
  }

  var api = {
    OPS: OPS,
    OP_LABELS: OP_LABELS,
    ROLES: ROLES,
    ROLE_LABELS: ROLE_LABELS,
    MISSING: MISSING,
    MUST_MODES: MUST_MODES,
    MISSING_REASONS: MISSING_REASONS,
    MISSING_REASON_LABELS: MISSING_REASON_LABELS,
    TIERS: TIERS,
    NO_SCORE: NO_SCORE,
    DEFAULT_TIERS: DEFAULT_TIERS,
    DEFAULT_CAP: DEFAULT_CAP,
    LIMITS: LIMITS,
    SYNONYMS: SYNONYMS,
    parseNumber: parseNumber,
    splitTerms: splitTerms,
    isBlank: isBlank,
    blankCriterion: blankCriterion,
    blankIcp: blankIcp,
    normalizeCriterion: normalizeCriterion,
    normalizeTiers: normalizeTiers,
    normalizeIcp: normalizeIcp,
    incompleteReason: incompleteReason,
    describe: describe,
    describeIcp: describeIcp,
    evaluate: evaluate,
    tierFor: tierFor,
    tierRank: tierRank,
    matchHeader: matchHeader,
    guessColumns: guessColumns,
    profileColumn: profileColumn,
    scoreAccount: scoreAccount,
    scoreAll: scoreAll,
    missingReport: missingReport,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
