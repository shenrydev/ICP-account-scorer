// The backtest: sets the tiers and the criteria next to what actually
// happened. One column of the file says whether each account was won or
// lost, and this file counts the win rate in each tier and for each
// criterion. Pure data in, pure data out: no DOM and no network.
//
// It only counts. It makes no claim that a gap is real or that the profile
// caused it. A group with fewer accounts than MIN_GROUP is marked as too
// small to read, and the count is always stated next to the rate.
(function (root) {
  "use strict";

  // A group needs at least this many accounts with an outcome before its
  // win rate is compared with another. It is a plain floor, not a test.
  var MIN_GROUP = 5;
  // The most distinct values of the outcome column that the picker lists.
  var MAX_VALUES = 20;
  var SIDES = ["won", "lost", "skip"];
  var SIDE_LABELS = { won: "Counts as won", lost: "Counts as lost", skip: "Leave out" };

  // Column names that usually hold the outcome, and the cell values that
  // usually mean won or lost. Only ever a first guess that the page shows
  // and the user can change.
  var COLUMN_WORDS = ["outcome", "deal outcome", "won or lost", "won lost", "closed won or lost", "deal result", "result"];
  var WON_WORDS = ["won", "closed won", "win", "yes", "true", "customer"];
  var LOST_WORDS = ["lost", "closed lost", "loss", "no", "false"];

  var NOTE =
    "This counts what happened in this file and nothing more. A group with fewer than " + MIN_GROUP +
    " accounts that have an outcome is marked as too small to read. A larger group can still move a lot with one or two accounts, and a gap is not proof that the profile caused it.";
  var CIRCULAR = "A criterion checks the outcome column itself, so its line in the table below says nothing new.";

  // Lower case, with every run of anything that is not a letter or a digit
  // turned into one space. "Closed-Won" and "closed won " are the same value.
  function fold(value) {
    return String(value === null || value === undefined ? "" : value)
      .toLowerCase()
      .replace(/[^a-z0-9\u00c0-\uffff]+/g, " ")
      .trim()
      .slice(0, 120);
  }

  // The position of the header that looks like an outcome column, or -1.
  function guessColumn(headers) {
    if (!Array.isArray(headers)) return -1;
    for (var w = 0; w < COLUMN_WORDS.length; w++) {
      for (var i = 0; i < headers.length; i++) if (fold(headers[i]) === COLUMN_WORDS[w]) return i;
    }
    return -1;
  }

  // What a value most likely counts as, for the picker's starting point.
  function guessSide(folded) {
    if (WON_WORDS.indexOf(folded) !== -1) return "won";
    if (LOST_WORDS.indexOf(folded) !== -1) return "lost";
    return "skip";
  }

  // The distinct values of one column, most common first, for the picker.
  // Returns { values: [{ folded, text, count }], blank, unlisted, unlistedCount }.
  // Past MAX_VALUES, the rarer values are not listed and are left out.
  function listValues(rows, index) {
    var seen = [];
    var entries = [];
    var blank = 0;
    for (var r = 0; r < rows.length; r++) {
      var folded = fold(rows[r][index]);
      if (folded === "") {
        blank++;
        continue;
      }
      var at = seen.indexOf(folded);
      if (at === -1) {
        seen.push(folded);
        entries.push({ folded: folded, text: String(rows[r][index]).replace(/\s+/g, " ").trim().slice(0, 120), count: 1, first: entries.length });
      } else entries[at].count++;
    }
    entries.sort(function (a, b) {
      return b.count - a.count || a.first - b.first;
    });
    var listed = entries.slice(0, MAX_VALUES).map(function (entry) {
      return { folded: entry.folded, text: entry.text, count: entry.count };
    });
    var unlistedCount = 0;
    entries.slice(MAX_VALUES).forEach(function (entry) {
      unlistedCount += entry.count;
    });
    return { values: listed, blank: blank, unlisted: Math.max(0, entries.length - MAX_VALUES), unlistedCount: unlistedCount };
  }

  // One cell as "won", "lost", "blank" or "other". `won` and `lost` are
  // lists of folded values. A value in both lists counts as neither.
  function classify(value, won, lost) {
    var folded = fold(value);
    if (folded === "") return "blank";
    var isWon = won.indexOf(folded) !== -1;
    var isLost = lost.indexOf(folded) !== -1;
    if (isWon === isLost) return "other";
    return isWon ? "won" : "lost";
  }

  function group() {
    return { won: 0, lost: 0, decided: 0, rate: null, small: true };
  }

  function add(target, side) {
    target[side]++;
    target.decided++;
  }

  function finish(target) {
    target.rate = target.decided > 0 ? Math.round((100 * target.won) / target.decided) : null;
    target.small = target.decided < MIN_GROUP;
    return target;
  }

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  // "6 of 8 (75%)", or "None" for a group with no outcome in it.
  function groupText(target) {
    return target.decided === 0 ? "None" : target.won + " of " + target.decided + " (" + target.rate + "%)";
  }

  function joinWords(list) {
    if (list.length <= 1) return list.join("");
    return list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
  }

  // Whether tier A won more often than each other tier, in plain words.
  function verdictFor(tiers) {
    var top = tiers[0];
    if (top.decided === 0) return { kind: "small", text: "Tier A has no accounts with an outcome, so there is nothing to compare." };
    if (top.small) {
      return {
        kind: "small",
        text: "Tier A has " + plural(top.decided, "account", "accounts") + " with an outcome. That is fewer than " + MIN_GROUP + ", too small to read anything into.",
      };
    }
    var higher = [];
    var notHigher = [];
    var small = [];
    tiers.slice(1).forEach(function (entry) {
      // A tier with no accounts at all is not worth a mention.
      if (entry.noScore || entry.accounts === 0) return;
      if (entry.small) small.push(entry.tier + " (" + entry.decided + " with an outcome)");
      else if (top.rate > entry.rate) higher.push(entry.tier + " (" + entry.rate + "%)");
      else notHigher.push(entry.tier + " (" + entry.rate + "%)");
    });
    var text = "Tier A won " + groupText(top) + ".";
    if (higher.length > 0) text += " That is a higher win rate than " + joinWords(higher) + ".";
    if (notHigher.length > 0) text += " It is not higher than " + joinWords(notHigher) + ".";
    if (small.length > 0) text += " Too small to compare, with fewer than " + MIN_GROUP + ": " + joinWords(small) + ".";
    var kind = higher.length + notHigher.length === 0 ? "alone" : notHigher.length > 0 ? "nothigher" : "higher";
    return { kind: kind, text: text };
  }

  // The gap for one criterion, in plain words.
  function gapText(row) {
    if (row.gap === null) return "Not compared";
    if (row.gap === 0) return "No gap";
    return Math.abs(row.gap) + " " + (Math.abs(row.gap) === 1 ? "point" : "points") + (row.gap > 0 ? " higher when met" : " lower when met");
  }

  // Why a criterion is not compared, and how many accounts had no value.
  function noteText(row) {
    var parts = [];
    if (row.met.small) parts.push("Too small to read: " + plural(row.met.decided, "account", "accounts") + " met it, fewer than " + MIN_GROUP + ".");
    if (row.notMet.small) parts.push("Too small to read: " + plural(row.notMet.decided, "account", "accounts") + " did not meet it, fewer than " + MIN_GROUP + ".");
    if (row.missing > 0) parts.push(plural(row.missing, "account", "accounts") + " had no value and " + (row.missing === 1 ? "is" : "are") + " in neither group.");
    return parts.join(" ");
  }

  function tierNote(entry) {
    if (entry.decided === 0) return "No outcome to read.";
    return entry.small ? "Too small to read: fewer than " + MIN_GROUP + "." : "";
  }

  // The line that says how many accounts took part and how many were left out.
  function headline(backtest) {
    var text = backtest.decided + " of " + plural(backtest.total, "account", "accounts") + " " + (backtest.decided === 1 ? "has" : "have") + " an outcome: " +
      backtest.won + " won and " + backtest.lost + " lost";
    text += backtest.rate === null ? "." : " (" + backtest.rate + "% won).";
    text += " Left out: " + backtest.blank + " blank and " + backtest.other + " with another value.";
    return text;
  }

  // `result` is what scoreAll in rules.js returns. `index` is the position
  // of the outcome column in `table`. `won` and `lost` are lists of folded
  // values. `options.tiers` and `options.noScore` name the tiers in order.
  // `options.rows` is optional: a list with true for each row to count.
  // Returns { ok: false, message } when there is nothing to count yet.
  function run(result, table, index, won, lost, options) {
    var tierNames = options.tiers.concat([options.noScore]);
    if (!table || index < 0 || index >= table.headers.length) return { ok: false, message: "Pick the column that says won or lost." };
    if (won.length === 0 || lost.length === 0) return { ok: false, message: "Pick at least one value that counts as won and one that counts as lost." };

    // `options.rows`, when given, holds true for each row that takes part.
    // A row that does not is in no count at all, as if it were not in the file.
    var mask = Array.isArray(options.rows) ? options.rows : null;
    var out = { ok: true, column: table.headers[index], minGroup: MIN_GROUP, total: 0, won: 0, lost: 0, decided: 0, blank: 0, other: 0, rate: null, circular: Boolean(options.circular) };
    var tiers = tierNames.map(function (name) {
      var entry = group();
      entry.tier = name;
      entry.accounts = 0;
      entry.noScore = name === options.noScore;
      return entry;
    });
    var criteria = [];
    var slots = [];
    var outcomes = [];

    table.rows.forEach(function (cells, row) {
      if (mask !== null && mask[row] !== true) {
        outcomes.push("");
        return;
      }
      out.total++;
      var account = result.accounts[row];
      var side = classify(cells[index], won, lost);
      var tier = tiers[tierNames.indexOf(account.tier)];
      if (tier) tier.accounts++;
      if (side === "blank" || side === "other") {
        out[side]++;
        outcomes.push("");
        return;
      }
      outcomes.push(side);
      out[side]++;
      out.decided++;
      if (tier) add(tier, side);
      account.details.forEach(function (detail) {
        var at = slots.indexOf(detail.index);
        if (at === -1) {
          at = slots.length;
          slots.push(detail.index);
          criteria.push({ index: detail.index, label: detail.label, role: detail.role, met: group(), notMet: group(), missing: 0, gap: null });
        }
        if (detail.outcome === "met") add(criteria[at].met, side);
        else if (detail.outcome === "notmet") add(criteria[at].notMet, side);
        else criteria[at].missing++;
      });
    });

    out.rate = out.decided > 0 ? Math.round((100 * out.won) / out.decided) : null;
    tiers.forEach(finish);
    criteria.sort(function (a, b) {
      return a.index - b.index;
    });
    tiers.forEach(function (entry) {
      entry.text = groupText(entry);
      entry.note = tierNote(entry);
    });
    criteria.forEach(function (row) {
      finish(row.met);
      finish(row.notMet);
      row.gap = row.met.small || row.notMet.small ? null : row.met.rate - row.notMet.rate;
      row.metText = groupText(row.met);
      row.notMetText = groupText(row.notMet);
      row.gapText = gapText(row);
      row.note = noteText(row);
    });
    // The "No score" line is only kept when an account landed there.
    out.tiers = tiers.filter(function (entry) {
      return !entry.noScore || entry.accounts > 0;
    });
    out.criteria = criteria;
    out.outcomes = outcomes;
    out.verdict =
      out.decided === 0
        ? { kind: "none", text: "No account has a value that counts as won or lost, so there is nothing to check yet." }
        : verdictFor(out.tiers);
    out.headline = headline(out);
    out.note = NOTE;
    out.warning = out.circular ? CIRCULAR : "";
    return out;
  }

  // ---- Suggested weights ------------------------------------------------
  //
  // A proposal for the weights, worked out from the counts above by one
  // plain rule. Nothing here is fitted by a model and nothing is sent:
  //
  //   gap       = win rate when met minus win rate when not met, in points,
  //               rounded to one decimal
  //   scale     = the largest weight in use now among the criteria compared
  //   suggested = gap / the largest gap x scale, rounded to one decimal
  //
  // A gap that is not above 0 gets weight 0. A criterion with a group under
  // MIN_GROUP on either side, or one that checks the outcome column itself,
  // keeps the weight it has. A disqualifier has no weight and is not listed.
  //
  // It is refused under SUGGEST_MIN accounts with an outcome, or under
  // SUGGEST_MIN_SIDE won or lost. Both are plain floors, not tests.
  var SUGGEST_MIN = 30;
  var SUGGEST_MIN_SIDE = 5;
  var SUGGEST_RULE =
    "The rule: for each scored criterion, the gap is its win rate when met minus its win rate when not met, in points, rounded to one decimal. " +
    "The largest gap gets the largest weight you use now, and every other weight is its gap divided by the largest gap, times that weight, rounded to one decimal. " +
    "A gap that is not above 0 gets weight 0. A criterion with fewer than " + MIN_GROUP + " accounts on either side keeps its weight. Disqualifiers have no weight.";

  function oneDecimal(number) {
    return Math.round(number * 10) / 10;
  }

  // A win rate with one decimal, such as "48%" or "18.2%".
  function rateText(target) {
    return oneDecimal((100 * target.won) / target.decided) + "%";
  }

  // `backtest` is what run returns. `weights` holds the weight in use now
  // for each criterion of the profile, by position. `options.circular` lists
  // the positions of criteria that check the outcome column itself.
  // Returns { ok: false, message } when there is nothing to suggest.
  function suggestWeights(backtest, weights, options) {
    if (!backtest || backtest.ok !== true || !Array.isArray(weights)) return { ok: false, message: "Run a backtest first." };
    var counts = backtest.decided + " with an outcome: " + backtest.won + " won and " + backtest.lost + " lost";
    if (backtest.decided < SUGGEST_MIN || backtest.won < SUGGEST_MIN_SIDE || backtest.lost < SUGGEST_MIN_SIDE) {
      return {
        ok: false,
        message:
          "No weights are suggested from this file. A suggestion needs at least " + SUGGEST_MIN + " accounts with an outcome, with at least " + SUGGEST_MIN_SIDE +
          " won and " + SUGGEST_MIN_SIDE + " lost. This file has " + counts + ".",
      };
    }
    var circular = options && Array.isArray(options.circular) ? options.circular : [];
    var rows = [];
    backtest.criteria.forEach(function (row) {
      if (row.role === "disqualify") return;
      var current = weights[row.index];
      if (typeof current !== "number" || !isFinite(current) || current < 0) return;
      var entry = { index: row.index, label: row.label, role: row.role, current: current, suggested: current, changed: false, kind: "kept", gap: null, metText: row.metText, notMetText: row.notMetText, math: "", note: "" };
      // The counts behind the two win rates, so the arithmetic starts from them.
      entry.counts = "Won " + row.met.won + " of " + row.met.decided + " when met and " + row.notMet.won + " of " + row.notMet.decided + " when not met";
      if (circular.indexOf(row.index) !== -1) entry.note = "Kept. It checks the outcome column itself, so its gap says nothing.";
      else if (row.met.small || row.notMet.small) {
        entry.note =
          "Kept. Too small to read: " +
          (row.met.small ? plural(row.met.decided, "account", "accounts") + " met it" : plural(row.notMet.decided, "account", "accounts") + " did not meet it") +
          ", fewer than " + MIN_GROUP + ".";
      } else {
        entry.kind = "compared";
        entry.gap = oneDecimal((100 * row.met.won) / row.met.decided - (100 * row.notMet.won) / row.notMet.decided);
        entry.math = rateText(row.met) + " - " + rateText(row.notMet) + " = " + entry.gap;
      }
      rows.push(entry);
    });
    var compared = rows.filter(function (entry) {
      return entry.kind === "compared";
    });
    var top = 0;
    var scale = 0;
    var smallest = null;
    compared.forEach(function (entry) {
      if (entry.gap > top) top = entry.gap;
      if (entry.current > scale) scale = entry.current;
    });
    backtest.criteria.forEach(function (row) {
      if (!compared.some(function (entry) { return entry.index === row.index; })) return;
      var least = Math.min(row.met.decided, row.notMet.decided);
      if (smallest === null || least < smallest) smallest = least;
    });
    if (compared.length === 0)
      return { ok: false, message: "No weights are suggested. No criterion has at least " + MIN_GROUP + " accounts with an outcome on both sides, met and not met. This file has " + counts + "." };
    if (top <= 0)
      return { ok: false, message: "No weights are suggested. No criterion that can be compared had a higher win rate when met than when not met. This file has " + counts + "." };
    if (scale <= 0) scale = 1;
    var changes = 0;
    // How far one account moves the win rate of the smallest group, in points.
    var swing = Math.round(100 / smallest);
    compared.forEach(function (entry) {
      if (entry.gap <= 0) {
        entry.suggested = 0;
        entry.math += ". Not above 0, so 0";
      } else {
        entry.suggested = oneDecimal((entry.gap / top) * scale);
        entry.math += ". " + entry.gap + " / " + top + " x " + scale + " = " + entry.suggested;
      }
      entry.changed = entry.suggested !== entry.current;
      if (entry.changed) changes++;
    });
    return {
      ok: true,
      decided: backtest.decided,
      won: backtest.won,
      lost: backtest.lost,
      top: top,
      scale: scale,
      smallest: smallest,
      rows: rows,
      changes: changes,
      rule: SUGGEST_RULE,
      warning:
        "Read this first. These weights come from the same " + backtest.decided + " accounts the backtest counts (" + backtest.won + " won and " + backtest.lost +
        " lost). Fitting weights to accounts and then testing on those same accounts flatters the result: the backtest will look better with them, whether or not they hold up on accounts that were not used. " +
        "The smallest group compared has " + plural(smallest, "account", "accounts") +
        (swing >= 1 ? ", where one account moves its win rate by about " + swing + " " + (swing === 1 ? "point" : "points") : "") +
        ". Small groups like that can turn a gap around. Nothing changes unless you press the button.",
    };
  }

  // ---- The holdout check ------------------------------------------------
  //
  // The accounts with an outcome are split into a fit part and a test part
  // by a rule that gives the same split every time for the same file, the
  // same share and the same seed. The suggested weights are worked out on
  // the fit part alone, and the tiers they give are then counted on the
  // test part, which had no say in them. Nothing here is random in the
  // sense of changing from one run to the next, and nothing is sent.
  //
  // The rule: the won accounts, in the order of the file, are shuffled by a
  // small fixed number generator started from the seed. The lost accounts
  // are shuffled after them by the same generator. The first share of each
  // list goes to the test part, rounded to the nearest account, and the
  // rest to the fit part. Splitting won and lost apart keeps about the same
  // win rate in both parts.
  var HOLDOUT = { share: 30, minShare: 10, maxShare: 50, seed: 1, maxSeed: 999999, minTest: 2 * MIN_GROUP };
  var HOLDOUT_RULE =
    "The split: the won accounts, in the order of the file, are shuffled by a fixed rule started from the seed, then the lost accounts by the same rule. " +
    "The first share of each goes to the test part, rounded to the nearest account, and the rest to the fit part. The same file, share and seed always give the same split. " +
    "Accounts with no outcome are in neither part.";
  var HOLDOUT_SHOWS =
    "What this shows: how tiers built with weights from the fit part did on accounts those weights were not worked out from. The fitting itself cannot flatter the test part's numbers.";
  var HOLDOUT_LIMITS = [
    "The test part is small. Read each count next to its rate, and treat a group under " + MIN_GROUP + " as too small to read.",
    "Another seed gives another split and can give another answer. Try a few. If you keep the seed that looks best, you have fitted to the test part too.",
    "Both parts come from one file: the same period, the same team and the same choice of which accounts to work. It is not a check on accounts from anywhere else.",
    "The criteria and the cut-offs were chosen with every account in view, the test part included. Only the weights were kept away from it.",
    "It counts what happened. It does not say a gap is real, or that the profile caused it.",
  ];

  // A whole number in a range from typed text or a number, or null.
  function wholeIn(value, low, high) {
    var text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
    if (!/^\d{1,9}$/.test(text)) return null;
    var number = Number(text);
    return number >= low && number <= high ? number : null;
  }

  function cleanShare(value) {
    return wholeIn(value, HOLDOUT.minShare, HOLDOUT.maxShare);
  }

  function cleanSeed(value) {
    return wholeIn(value, 0, HOLDOUT.maxSeed);
  }

  // A small fixed number generator (the one known as mulberry32). The same
  // seed always gives the same run of numbers from 0 up to, not including, 1.
  function generator(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, next) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(next() * (i + 1));
      var kept = list[i];
      list[i] = list[j];
      list[j] = kept;
    }
    return list;
  }

  // `outcomes` holds "won", "lost" or "" for each row, as run returns it.
  // Returns { parts, fit, test }: for each row "fit", "test" or "", and the
  // counts of each part. `share` is the whole percent that goes to the test.
  function split(outcomes, share, seed) {
    var next = generator(seed);
    var parts = outcomes.map(function () {
      return "";
    });
    var counts = { fit: { won: 0, lost: 0, decided: 0 }, test: { won: 0, lost: 0, decided: 0 } };
    ["won", "lost"].forEach(function (side) {
      var rows = [];
      outcomes.forEach(function (outcome, row) {
        if (outcome === side) rows.push(row);
      });
      shuffle(rows, next);
      var held = Math.round((rows.length * share) / 100);
      rows.forEach(function (row, at) {
        var part = at < held ? "test" : "fit";
        parts[row] = part;
        counts[part][side]++;
        counts[part].decided++;
      });
    });
    return { parts: parts, fit: counts.fit, test: counts.test };
  }

  function partText(counts) {
    return plural(counts.decided, "account", "accounts") + " (" + counts.won + " won and " + counts.lost + " lost)";
  }

  // `input` holds
  //   result, table, index, won, lost, options   as for run
  //   weights    the weight in use for each criterion, by position
  //   circular   positions of criteria that check the outcome column
  //   share      whole percent held back for the test part
  //   seed       whole number that starts the split
  //   rescore    function (weights) that returns the scores with those
  //              weights, in the shape scoreAll in rules.js returns
  // Returns { ok: false, message } when either part is too small, or when
  // the fit part gives no weights. Otherwise the split, the weights fitted
  // on the fit part, and for each tier four groups side by side: the test
  // part and every account with an outcome, each with the weights in use
  // and with fitted weights. The last of the four is the same-accounts
  // figure: weights fitted on every account and counted on those same ones.
  function holdout(input) {
    var full = run(input.result, input.table, input.index, input.won, input.lost, input.options);
    if (!full.ok) return { ok: false, message: full.message };
    var share = cleanShare(input.share);
    var seed = cleanSeed(input.seed);
    if (share === null) return { ok: false, invalid: true, message: "The share held back must be a whole number from " + HOLDOUT.minShare + " to " + HOLDOUT.maxShare + "." };
    if (seed === null) return { ok: false, invalid: true, message: "The seed must be a whole number from 0 to " + HOLDOUT.maxSeed + "." };
    var parts = split(full.outcomes, share, seed);
    var splitText =
      "With " + share + "% held back and seed " + seed + ", the fit part is " + partText(parts.fit) + " and the test part is " + partText(parts.test) + ".";
    if (
      parts.fit.decided < SUGGEST_MIN || parts.fit.won < SUGGEST_MIN_SIDE || parts.fit.lost < SUGGEST_MIN_SIDE ||
      parts.test.decided < HOLDOUT.minTest || parts.test.won < MIN_GROUP || parts.test.lost < MIN_GROUP
    ) {
      return {
        ok: false,
        message:
          "No holdout check on this file. The fit part needs at least " + SUGGEST_MIN + " accounts with an outcome, with at least " + SUGGEST_MIN_SIDE + " won and " + SUGGEST_MIN_SIDE +
          " lost. The test part needs at least " + HOLDOUT.minTest + ", with at least " + MIN_GROUP + " won and " + MIN_GROUP + " lost. " + splitText,
      };
    }
    function mask(name) {
      return parts.parts.map(function (part) {
        return part === name;
      });
    }
    function sub(result, rows) {
      return run(result, input.table, input.index, input.won, input.lost, { tiers: input.options.tiers, noScore: input.options.noScore, circular: input.options.circular, rows: rows });
    }
    function weightsFrom(suggestion) {
      var list = input.weights.slice();
      suggestion.rows.forEach(function (row) {
        list[row.index] = row.suggested;
      });
      return list;
    }
    var fitted = suggestWeights(sub(input.result, mask("fit")), input.weights, { circular: input.circular });
    if (!fitted.ok) return { ok: false, message: "No holdout check: the fit part alone gives no weights. " + splitText + " On the fit part: " + fitted.message };

    var testNow = sub(input.result, mask("test"));
    var testFitted = sub(input.rescore(weightsFrom(fitted)), mask("test"));
    var same = suggestWeights(full, input.weights, { circular: input.circular });
    var allFitted = same.ok ? run(input.rescore(weightsFrom(same)), input.table, input.index, input.won, input.lost, input.options) : null;

    function tierOf(backtest, name) {
      var found = null;
      if (backtest) backtest.tiers.forEach(function (entry) {
        if (entry.tier === name) found = entry;
      });
      return found;
    }
    function cell(entry) {
      if (!entry || entry.decided === 0) return "None";
      return groupText(entry) + (entry.small ? ", too small to read" : "");
    }
    var tiers = input.options.tiers.concat([input.options.noScore]).map(function (name) {
      var groups = [tierOf(testNow, name), tierOf(testFitted, name), tierOf(full, name), tierOf(allFitted, name)];
      return {
        tier: name,
        used: groups.some(Boolean),
        testNow: cell(groups[0]),
        testFitted: cell(groups[1]),
        allNow: cell(groups[2]),
        allFitted: allFitted === null ? "No weights suggested" : cell(groups[3]),
        groups: groups,
      };
    }).filter(function (row) {
      return row.used;
    });

    var sameBy = {};
    if (same.ok) same.rows.forEach(function (row) {
      sameBy[row.index] = row;
    });
    var weights = fitted.rows.map(function (row) {
      return {
        index: row.index,
        label: row.label,
        role: row.role,
        current: row.current,
        suggested: row.suggested,
        changed: row.changed,
        kind: row.kind,
        all: sameBy[row.index] ? sameBy[row.index].suggested : null,
        allKind: sameBy[row.index] ? sameBy[row.index].kind : "",
        math: row.counts + ". " + (row.kind === "compared" ? row.math + "." : row.note),
      };
    });

    // Tier A on the test part, before and after, in plain words.
    var top = tiers[0].groups;
    var verdict;
    if (!top[0] || !top[1] || top[0].small || top[1].small) {
      verdict =
        "In the test part, tier A has " + plural(top[0] ? top[0].decided : 0, "account", "accounts") + " with an outcome with the weights in use and " +
        (top[1] ? top[1].decided : 0) + " with the fitted weights. A group under " + MIN_GROUP + " is too small to read, so this split says nothing either way about tier A.";
    } else {
      verdict =
        "In the test part, tier A won " + groupText(top[0]) + " with the weights in use and " + groupText(top[1]) + " with the weights fitted on the fit part. " +
        (top[1].rate > top[0].rate
          ? "That is higher with the fitted weights, on accounts they were not fitted to."
          : top[1].rate < top[0].rate
            ? "That is lower with the fitted weights, on accounts they were not fitted to."
            : "That is the same rate either way.") +
        " One account moves the smaller of those two groups by about " + Math.round(100 / Math.min(top[0].decided, top[1].decided)) + " points.";
    }
    if (allFitted !== null && top[2] && top[3] && top[2].decided > 0 && top[3].decided > 0)
      verdict +=
        " The same-accounts figure, for comparison: with weights fitted on all " + full.decided + " accounts and counted on those same accounts, tier A goes from " +
        groupText(top[2]) + " to " + groupText(top[3]) + ". That figure is flattered by the fitting. The test part's is not.";

    return {
      ok: true,
      share: share,
      seed: seed,
      parts: parts.parts,
      fit: parts.fit,
      test: parts.test,
      splitText: splitText,
      tiers: tiers,
      weights: weights,
      rows: fitted.rows,
      changes: fitted.changes,
      top: fitted.top,
      scale: fitted.scale,
      verdict: verdict,
      rule: HOLDOUT_RULE,
      shows: HOLDOUT_SHOWS,
      limits: HOLDOUT_LIMITS.slice(),
    };
  }

  var api = {
    MIN_GROUP: MIN_GROUP,
    SUGGEST_MIN: SUGGEST_MIN,
    SUGGEST_MIN_SIDE: SUGGEST_MIN_SIDE,
    SUGGEST_RULE: SUGGEST_RULE,
    suggestWeights: suggestWeights,
    HOLDOUT: HOLDOUT,
    HOLDOUT_RULE: HOLDOUT_RULE,
    HOLDOUT_SHOWS: HOLDOUT_SHOWS,
    HOLDOUT_LIMITS: HOLDOUT_LIMITS,
    cleanShare: cleanShare,
    cleanSeed: cleanSeed,
    split: split,
    holdout: holdout,
    MAX_VALUES: MAX_VALUES,
    SIDES: SIDES,
    SIDE_LABELS: SIDE_LABELS,
    NOTE: NOTE,
    CIRCULAR: CIRCULAR,
    fold: fold,
    guessColumn: guessColumn,
    guessSide: guessSide,
    listValues: listValues,
    classify: classify,
    groupText: groupText,
    gapText: gapText,
    noteText: noteText,
    tierNote: tierNote,
    headline: headline,
    run: run,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerBacktest = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
