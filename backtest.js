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
  // Returns { ok: false, message } when there is nothing to count yet.
  function run(result, table, index, won, lost, options) {
    var tierNames = options.tiers.concat([options.noScore]);
    if (!table || index < 0 || index >= table.headers.length) return { ok: false, message: "Pick the column that says won or lost." };
    if (won.length === 0 || lost.length === 0) return { ok: false, message: "Pick at least one value that counts as won and one that counts as lost." };

    var out = { ok: true, column: table.headers[index], minGroup: MIN_GROUP, total: table.rows.length, won: 0, lost: 0, decided: 0, blank: 0, other: 0, rate: null, circular: Boolean(options.circular) };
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

  var api = {
    MIN_GROUP: MIN_GROUP,
    SUGGEST_MIN: SUGGEST_MIN,
    SUGGEST_MIN_SIDE: SUGGEST_MIN_SIDE,
    SUGGEST_RULE: SUGGEST_RULE,
    suggestWeights: suggestWeights,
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
