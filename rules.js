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
    return check(criterion, value, null);
  }

  // The same check with the criterion's values already folded, for code
  // that checks many cells against one criterion. `folded` is null or the
  // list of fold(term) for each of its terms.
  function check(criterion, value, folded) {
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
      var term = folded === null ? fold(criterion.terms[i]) : folded[i];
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
      var detail = { index: index, label: label, column: criterion.column, position: position, role: criterion.role, weight: criterion.weight, outcome: result.outcome, unreadable: result.unreadable, reason: reason, value: value, counted: false };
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

  // ---- What would move an account up a tier ------------------------------
  //
  // For one scored account: the criteria it does not meet now that, if met,
  // would lift it to the next tier, smallest set first. Rules only: the
  // weights and the cut-offs in use, and the same arithmetic as the score.

  // The most sets listed for one account, and the most combinations tried.
  var NEXT_OPTIONS = 3;
  var NEXT_BUDGET = 4000;
  var NEXT_NOTE =
    "Worked out from the weights and cut-offs in use and nothing else. It says what the arithmetic needs. It does not say the account can change, or that it should.";

  // A copy of a profile with other weights, by position. A weight that is
  // not a number from 0 to the limit leaves that criterion as it is.
  function withWeights(icp, weights) {
    return {
      name: icp.name,
      description: icp.description,
      missing: icp.missing,
      mustMode: icp.mustMode,
      cap: icp.cap,
      tiers: { a: icp.tiers.a, b: icp.tiers.b, c: icp.tiers.c },
      criteria: icp.criteria.map(function (criterion, index) {
        var weight = Array.isArray(weights) ? weights[index] : undefined;
        var ok = typeof weight === "number" && isFinite(weight) && weight >= 0 && weight <= LIMITS.weight;
        return { column: criterion.column, op: criterion.op, role: criterion.role, weight: ok ? weight : criterion.weight, min: criterion.min, max: criterion.max, terms: criterion.terms.slice() };
      }),
    };
  }

  // The most values tried for one column when looking for one that meets a set.
  var NEXT_VALUES = 120;

  // The score and the tier an account would have if the criteria at the
  // positions in `flipped` were met and every other check stayed as it is,
  // and, with `cleared`, if no disqualifier matched. This is the most a set
  // could give. It is not what a set is said to give: see `projector`.
  function ideal(icp, details, flipped, cleared) {
    var total = 0;
    var earned = 0;
    var mustFailed = 0;
    var disqualified = 0;
    details.forEach(function (detail) {
      var met = detail.outcome === "met";
      if (detail.role === "disqualify") {
        if (met && !cleared) disqualified++;
        return;
      }
      if (flipped.indexOf(detail.index) !== -1) met = true;
      else if (detail.outcome === "missing" && icp.missing === "skip") return;
      total += detail.weight;
      if (met) earned += detail.weight;
      else if (detail.role === "must") mustFailed++;
    });
    return settle(icp, total, earned, mustFailed, disqualified);
  }

  // The score and tier for these sums, by the same rules as scoreAccount.
  function settle(icp, total, earned, mustFailed, disqualified) {
    var raw = total > 0 ? Math.round((100 * earned) / total) : null;
    if (disqualified > 0) return { score: 0, tier: "Not a fit" };
    if (mustFailed > 0) {
      var limit = icp.mustMode === "cap" ? icp.cap : Math.max(0, icp.tiers.c - 1);
      var score = Math.min(raw === null ? 0 : raw, limit);
      return { score: score, tier: icp.mustMode === "cap" ? tierFor(score, icp.tiers) : "Not a fit" };
    }
    return { score: raw, tier: tierFor(raw, icp.tiers) };
  }

  // Which column a check reads, as one text: its place in the file, or, for a
  // column the file does not have, what its name would be matched by.
  function columnSlot(detail) {
    if (typeof detail.position === "number" && detail.position >= 0) return "at:" + detail.position;
    var target = plain(detail.column);
    var kinds = Object.keys(SYNONYMS);
    for (var k = 0; k < kinds.length; k++) if (SYNONYMS[kinds[k]].indexOf(target) !== -1) return "kind:" + kinds[k];
    return "name:" + target;
  }

  // The values worth trying in one column, for the checks in `group` that
  // read it: for each criterion the first values it names, then every
  // number at, between and beside the ends of the ranges, then one cell
  // that holds a word of every "contains" criterion and one for each pair
  // of them, then a few plain words, then the rest of the values named,
  // up to NEXT_VALUES in all. Returns [{ value, by }], where `by` lists
  // the places in `group` of the criteria that name the value.
  function valuesToTry(icp, group) {
    var out = [];
    var seen = {};
    function add(value, by) {
      var text = String(value);
      if (text === "") return;
      var id = "v" + text;
      if (own(seen, id)) {
        if (by !== -1 && seen[id].by.indexOf(by) === -1) seen[id].by.push(by);
        return;
      }
      if (out.length >= NEXT_VALUES) return;
      seen[id] = { value: text, by: by === -1 ? [] : [by] };
      out.push(seen[id]);
    }
    var ends = [];
    var holds = [];
    var rest = [];
    group.forEach(function (detail, at) {
      var criterion = icp.criteria[detail.index];
      if (criterion.op === "between") {
        [criterion.min, criterion.max].forEach(function (end) {
          if (end === null) return;
          add(end, at);
          if (ends.indexOf(end) === -1) ends.push(end);
        });
        return;
      }
      if (criterion.op === "contains" && criterion.terms.length > 0) holds.push(criterion.terms[0]);
      // A value named by "contains none of" is not one that meets it.
      var names = criterion.op === "notcontains" ? -1 : at;
      criterion.terms.forEach(function (term, t) {
        if (t < 2) add(term, names);
        else rest.push([term, names]);
      });
    });
    ends.sort(function (x, y) {
      return x - y;
    });
    ends.forEach(function (end, at) {
      if (at + 1 < ends.length) add((end + ends[at + 1]) / 2, -1);
    });
    if (ends.length > 0) {
      add(ends[0] - 1, -1);
      add(ends[ends.length - 1] + 1, -1);
    }
    if (holds.length > 1) add(holds.join(", "), -1);
    ["other", "n/a", "unlisted"].forEach(function (word) {
      add(word, -1);
    });
    for (var i = 0; i < holds.length && holds.length > 2; i++) for (var j = i + 1; j < holds.length; j++) add(holds[i] + ", " + holds[j], -1);
    rest.forEach(function (entry) {
      add(entry[0], entry[1]);
    });
    return out;
  }

  // Everything known about one column for one account: the checks that
  // read it, the values worth trying, and, worked out once for each value
  // when it is first needed, what every check would be for it.
  function columnGroup(icp, group) {
    var folded = group.map(function (detail) {
      return icp.criteria[detail.index].terms.map(fold);
    });
    var tries = valuesToTry(icp, group);
    var ready = false;
    function prepare() {
      if (ready) return;
      ready = true;
      tries.forEach(function (entry) {
        entry.outcomes = group.map(function (detail, at) {
          return check(icp.criteria[detail.index], entry.value, folded[at]).outcome;
        });
        // One bit for each check the value meets. A profile has at most 20 criteria.
        entry.met = 0;
        entry.outcomes.forEach(function (outcome, at) {
          if (outcome === "met") entry.met |= 1 << at;
        });
      });
    }
    // One value that meets every criterion at the places in `wanted`, with
    // what each check on the column would then be, or null when no value
    // tried meets them all. Among the values that do, the one taken matches
    // the fewest disqualifiers on the column, then leaves the other checks
    // on it closest to what they are now (unchanged is best, a check that
    // was missing and is now not met comes next, one that is lost after
    // that, and one that is met without being asked for last), and then is
    // a value one of the wanted criteria names itself.
    function valueFor(wanted) {
      prepare();
      var mask = 0;
      wanted.forEach(function (at) {
        mask |= 1 << at;
      });
      var best = null;
      for (var v = 0; v < tries.length; v++) {
        var entry = tries[v];
        if ((entry.met & mask) !== mask) continue;
        var hits = 0;
        var drift = 0;
        for (var i = 0; i < group.length; i++) {
          if (mask & (1 << i)) continue;
          var outcome = entry.outcomes[i];
          if (group[i].role === "disqualify") {
            if (outcome === "met") hits++;
          } else if (outcome !== group[i].outcome) drift += outcome === "met" ? 50 : group[i].outcome === "missing" ? 1 : 7;
        }
        var named = entry.by.some(function (at) {
          return wanted.indexOf(at) !== -1;
        })
          ? 0
          : 1;
        if (best === null || hits < best.hits || (hits === best.hits && (drift < best.drift || (drift === best.drift && named < best.named)))) {
          best = { value: entry.value, outcomes: entry.outcomes, hits: hits, drift: drift, named: named };
          if (hits === 0 && drift === 0 && named === 0) break;
        }
      }
      return best;
    }
    return { details: group, valueFor: valueFor };
  }

  // What a check on a column becomes, in words, when the column is given a
  // value for the sake of another criterion. "" when it stays as it is.
  function changeText(detail, outcome, cleared) {
    if (detail.role === "disqualify") {
      if (outcome === "met" && detail.outcome !== "met") return "the disqualifier " + detail.label + " would then match";
      // With `cleared`, the answer already says the disqualifier has to stop matching.
      if (outcome !== "met" && detail.outcome === "met") return cleared ? "" : "the disqualifier " + detail.label + " would stop matching";
      return "";
    }
    if (outcome === detail.outcome) return "";
    if (outcome === "missing") return detail.label + " could then not be checked";
    if (detail.outcome === "missing") return detail.label + " would then be checked and " + (outcome === "met" ? "met" : "not met");
    return detail.label + (outcome === "met" ? " would then be met too" : " would no longer be met");
  }

  // Works out what an account would score if the criteria at some
  // positions were met. Meeting a criterion means giving its column a value,
  // and that value is then what every other criterion on the same column
  // is checked against: one that was skipped for a blank cell is counted,
  // and one that was met may no longer be. So one value is found for each
  // column a set touches (see columnGroup), every check on that column is
  // worked out for it, and the score is the one a rescore of the changed
  // row gives. Returns a function of (flipped, cleared) that returns
  //   possible  false when no one value meets the set's criteria on a column
  //   score, tier
  //   values    [{ column, value }] the value used for each column touched
  //   notes     for each such column where another check changes, a sentence
  // With `cleared`, a disqualifier that matches now and whose column the
  // set does not touch is taken to stop matching, with the other checks on
  // its column left as they are.
  function projector(icp, details) {
    var slots = details.map(columnSlot);
    var groups = {};
    var memo = {};
    return function (flipped, cleared) {
      var touched = [];
      details.forEach(function (detail, at) {
        if (flipped.indexOf(detail.index) !== -1 && touched.indexOf(slots[at]) === -1) touched.push(slots[at]);
      });
      var now = {};
      var values = [];
      var notes = [];
      var possible = true;
      touched.forEach(function (slot) {
        if (!own(groups, slot))
          groups[slot] = columnGroup(
            icp,
            details.filter(function (detail, at) {
              return slots[at] === slot;
            })
          );
        var group = groups[slot].details;
        // The places in the group of the criteria to be met.
        var wanted = [];
        group.forEach(function (detail, at) {
          if (flipped.indexOf(detail.index) !== -1) wanted.push(at);
        });
        var id = slot + "|" + wanted.join(",");
        if (!own(memo, id)) memo[id] = groups[slot].valueFor(wanted);
        var pick = memo[id];
        if (pick === null) {
          possible = false;
          return;
        }
        var column = group[wanted[0]].column;
        var changes = [];
        group.forEach(function (detail, at) {
          now["i" + detail.index] = pick.outcomes[at];
          if (wanted.indexOf(at) !== -1) return;
          var words = changeText(detail, pick.outcomes[at], cleared);
          if (words !== "") changes.push(words);
        });
        values.push({ column: column, value: pick.value });
        if (changes.length > 0) notes.push("Worked out with " + column + " set to " + pick.value + ": " + joinAnd(changes) + ".");
      });
      if (!possible) return { possible: false, score: null, tier: NO_SCORE, values: [], notes: [] };
      var total = 0;
      var earned = 0;
      var mustFailed = 0;
      var disqualified = 0;
      details.forEach(function (detail) {
        var changed = own(now, "i" + detail.index);
        var outcome = changed ? now["i" + detail.index] : detail.outcome;
        if (detail.role === "disqualify") {
          if (outcome === "met" && (changed || !cleared)) disqualified++;
          return;
        }
        if (outcome === "missing" && icp.missing === "skip") return;
        total += detail.weight;
        if (outcome === "met") earned += detail.weight;
        else if (detail.role === "must") mustFailed++;
      });
      var settled = settle(icp, total, earned, mustFailed, disqualified);
      return { possible: true, score: settled.score, tier: settled.tier, values: values, notes: notes };
    };
  }

  // The score and the tier an account would have if the criteria at the
  // positions in `flipped` were met, and, with `cleared`, if no disqualifier
  // matched. `details` is the list scoreAccount returns. With nothing
  // flipped and nothing cleared it gives the score the account has. Two
  // criteria on one column are worked out together, as `projector` says.
  // For a set that no one value can meet it gives no score.
  function whatIf(icp, details, flipped, cleared) {
    var made = projector(icp, details)(flipped, cleared);
    return { score: made.score, tier: made.tier };
  }

  // What a criterion is now, in a few words.
  function nowText(detail) {
    return detail.outcome === "notmet" ? "not met now" : MISSING_REASON_LABELS[detail.reason] + " now";
  }

  function joinAnd(list) {
    if (list.length <= 1) return list.join("");
    return list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
  }

  // `account` is one entry of what scoreAll returns. Returns
  //   kind      "top", "noscore", "none" or "options"
  //   from, to  the tier it is in and the next one up
  //   cutoff    the lowest score of that next tier
  //   blockers  the disqualifiers it matches now, which must stop matching
  //   alone     with blockers: the score and tier once they no longer match
  //   options   [{ items: [{ index, label, now }], score, tier }], smallest first
  //   more      how many further sets of the last size listed were found
  //   partial   true when the search stopped before it had tried every set
  //   lines     the same in plain words, for the page
  function nextTier(icp, account) {
    var out = { kind: "options", from: account.tier, to: "", cutoff: null, blockers: [], alone: null, options: [], more: 0, partial: false, lines: [] };
    if (account.tier === NO_SCORE) {
      out.kind = "noscore";
      out.lines = ["No criterion could be checked for this account, so it has no tier to move up from. Fill in its missing fields first."];
      return out;
    }
    var rank = tierRank(account.tier);
    if (rank === 0) {
      out.kind = "top";
      out.lines = ["Already in tier A, the top tier."];
      return out;
    }
    out.to = TIERS[rank - 1];
    out.cutoff = icp.tiers[out.to.toLowerCase()];
    out.blockers = account.disqualified.slice();
    var cleared = out.blockers.length > 0;
    var reaches = function (outcome) {
      return tierRank(outcome.tier) <= rank - 1;
    };

    // The criteria that could change the answer: not met or not checked now,
    // and either weighted or a must-have. Must-haves first, then by weight.
    var candidates = account.details.filter(function (detail) {
      return detail.role !== "disqualify" && detail.outcome !== "met" && (detail.weight > 0 || detail.role === "must");
    });
    candidates.sort(function (a, b) {
      return (b.role === "must") - (a.role === "must") || b.weight - a.weight || a.index - b.index;
    });
    var positions = candidates.map(function (detail) {
      return detail.index;
    });
    var head = "To reach tier " + out.to + " (a score of " + out.cutoff + " or more)";
    var first = cleared
      ? "it would first have to stop matching " + (out.blockers.length === 1 ? "the disqualifier " : "the disqualifiers ") + joinAnd(out.blockers) + "."
      : "";

    // The most any set could give: every one of them met and nothing else changed.
    var best = ideal(icp, account.details, positions, cleared);
    var project = projector(icp, account.details);
    if (!reaches(best)) {
      out.kind = "none";
      out.lines = [
        head + ": no set of criteria gets it there with the weights in use. With every criterion met it would " +
          (best.score === null ? "have no score." : "score " + best.score + ", tier " + best.tier + "."),
      ];
      return out;
    }
    if (cleared) {
      var alone = ideal(icp, account.details, [], true);
      out.alone = alone;
      if (reaches(alone)) {
        out.lines = [head + ", " + first + " That alone would put it at " + alone.score + ", tier " + alone.tier + "."];
        return out;
      }
    }

    // A failed must-have that makes the account Not a fit is in every set.
    // One that could not be checked counts as failed only when missing
    // data counts as not met. When missing data is skipped, scoring leaves
    // it out, so it holds nothing back and is a criterion like any other.
    var forced = [];
    var free = [];
    candidates.forEach(function (detail) {
      var failed = detail.outcome === "notmet" || icp.missing !== "skip";
      if (detail.role === "must" && icp.mustMode !== "cap" && failed) forced.push(detail.index);
      else free.push(detail.index);
    });

    // Sets are tried smallest first. A set that holds a smaller set already
    // found is not listed: the smaller one is enough.
    var found = [];
    var tried = 0;
    var lastSize = 0;
    function holdsFound(picked) {
      return found.some(function (entry) {
        return entry.extra.every(function (index) {
          return picked.indexOf(index) !== -1;
        });
      });
    }
    function walk(start, size, picked) {
      if (out.partial) return;
      if (picked.length === size) {
        if (holdsFound(picked)) return;
        if (tried >= NEXT_BUDGET) {
          out.partial = true;
          return;
        }
        tried++;
        // A set that no one value in a column can meet is not a set the account could meet.
        var outcome = project(forced.concat(picked), cleared);
        if (outcome.possible && reaches(outcome)) {
          found.push({ extra: picked.slice(), score: outcome.score, tier: outcome.tier, size: forced.length + size, values: outcome.values, notes: outcome.notes });
          lastSize = size;
        }
        return;
      }
      for (var i = start; i <= free.length - (size - picked.length) && !out.partial; i++) walk(i + 1, size, picked.concat([free[i]]));
    }
    for (var size = 0; size <= free.length && !out.partial && found.length < NEXT_OPTIONS; size++) {
      if (size === 0 && forced.length === 0) continue;
      walk(0, size, []);
    }
    // If the search ran out before it found a set, one that works is built
    // by adding the heaviest criteria one at a time. It may not be the smallest.
    if (found.length === 0) {
      var grown = [];
      for (var g = 0; g < free.length; g++) {
        grown.push(free[g]);
        var outcome = project(forced.concat(grown), cleared);
        if (outcome.possible && reaches(outcome)) {
          found.push({ extra: grown.slice(), score: outcome.score, tier: outcome.tier, size: forced.length + grown.length, values: outcome.values, notes: outcome.notes });
          break;
        }
      }
    }
    // With two criteria on one column, meeting one can leave the other not
    // met, so it can be that no set gets there.
    if (found.length === 0) {
      out.kind = "none";
      out.lines = [head + ": no set of criteria gets it there. Some of its criteria read the same column, and a value that meets one of them leaves another not met."];
      if (out.partial) out.lines.push("The search stopped after " + NEXT_BUDGET + " sets, so there may be one it did not try.");
      return out;
    }

    var byIndex = {};
    candidates.forEach(function (detail) {
      byIndex[detail.index] = detail;
    });
    var listed = found.slice(0, NEXT_OPTIONS);
    out.more = found.filter(function (entry, at) {
      return at >= NEXT_OPTIONS && entry.extra.length === lastSize;
    }).length;
    out.options = listed.map(function (entry) {
      var items = forced.concat(entry.extra).map(function (index) {
        var detail = byIndex[index];
        return { index: index, label: detail.label, now: nowText(detail), must: detail.role === "must" };
      });
      return { items: items, score: entry.score, tier: entry.tier, values: entry.values, notes: entry.notes };
    });
    out.lines.push(head + ", " + (cleared ? first + " Then it would need " : "it would need ") + (out.options.length === 1 && out.more === 0 && !out.partial ? "this:" : "any one of these:"));
    out.options.forEach(function (option) {
      out.lines.push(
        (option.items.length === 1 ? "1 criterion: " : option.items.length + " criteria: ") +
          joinAnd(
            option.items.map(function (item) {
              return item.label + " (" + (item.must ? "must-have, " : "") + item.now + ")";
            })
          ) +
          ". The score would be " + option.score + ", tier " + option.tier + "." +
          (option.notes.length > 0 ? " " + option.notes.join(" ") : "")
      );
    });
    if (out.more > 0) out.lines.push("And " + out.more + " more " + (out.more === 1 ? "set" : "sets") + " of the same size.");
    if (out.partial)
      out.lines.push("The search stopped after " + NEXT_BUDGET + " sets, so there may be others, and a smaller one may exist.");
    return out;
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
    NEXT_OPTIONS: NEXT_OPTIONS,
    NEXT_BUDGET: NEXT_BUDGET,
    NEXT_VALUES: NEXT_VALUES,
    NEXT_NOTE: NEXT_NOTE,
    withWeights: withWeights,
    whatIf: whatIf,
    nextTier: nextTier,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
