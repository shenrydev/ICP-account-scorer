// Builds the text the page hands out: the Markdown summary and the rows of
// the scored CSV. Pure data in, pure text out: no DOM and no network.
// Every value that came from a file, a link, a text box or a model is
// escaped before it goes into Markdown, so it cannot add Markdown or HTML,
// break a table, or become a link. This file is never given an API key.
(function (root) {
  "use strict";

  var TITLE = "ICP Account Scorer";
  var TOP = 10;
  var DISCLAIMER =
    "The score is the weighted share of your own criteria that each account met. It is not a prediction, and it is only as good as the criteria and the data.";
  var AI_NOTE =
    "The AI score is advisory. It is one model's reading of the columns that were sent, shown next to the rules score and never in place of it.";

  // The columns added to the right of the original ones in the download.
  var SCORE_HEADERS = ["ICP score", "ICP tier", "Criteria met", "Criteria not met", "Missing fields", "Notes"];
  var AI_HEADERS = ["AI fit score", "AI reason", "AI opening angle"];
  // One more column, after those: the criteria that could not be checked
  // for the account, each with why.
  var MISSING_HEADER = "Criteria not checked";
  // The most accounts the summary lists one by one in the missing data
  // report. The download lists every account.
  var MISSING_TOP = 25;
  // One more column when a backtest is on: what the outcome cell counted as.
  var BACKTEST_HEADER = "Backtest outcome";

  // Cuts text to a limit without splitting a character in two.
  function cut(text, limit) {
    if (text.length <= limit) return text;
    var kept = text.slice(0, limit);
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept + "...";
  }

  // Makes one value safe to place in Markdown. Backslash goes first so the
  // escapes added after it are not escaped again.
  function escapeMarkdown(value, limit) {
    var text = String(value === undefined || value === null ? "" : value);
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    text = cut(text, limit > 0 ? limit : 300);
    return text
      .replace(/\\/g, "\\\\")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/[|`*_\[\]~#]/g, "\\$&")
      .replace(/\b(https?|ftp|mailto):/gi, "$1\\:")
      .replace(/\bwww\./gi, function (match) {
        return match.slice(0, 3) + "\\.";
      })
      // An "@" before a letter or a digit can be turned into a mention or a
      // mail link by a renderer. An empty HTML comment shows nothing and
      // splits the text in two, so neither is made.
      .replace(/@(?=[\p{L}\p{N}])/gu, "@<!-- -->");
  }

  var esc = escapeMarkdown;

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  // What to call an account: the cell in the name column, or its row number.
  function accountName(table, nameIndex, row) {
    var value = nameIndex >= 0 && table.rows[row] ? table.rows[row][nameIndex] : "";
    var text = String(value === undefined || value === null ? "" : value).replace(/\s+/g, " ").trim();
    return text !== "" ? text : "Row " + (row + 2);
  }

  function scoreText(account) {
    return account.score === null ? "No score" : String(account.score);
  }

  // What happened to an account beyond its criteria, in a few words.
  function notes(account) {
    var out = [];
    if (account.disqualified.length > 0) out.push("Disqualified: " + account.disqualified.join("; "));
    if (account.mustFailed.length > 0) out.push("Must-have not met: " + account.mustFailed.join("; "));
    if (account.capped) out.push("Score lowered from " + account.raw + " because a must-have was not met");
    if (account.score === null) out.push("No criterion could be checked");
    return out.join(". ");
  }

  // The two settings in plain words.
  function settingLines(icp) {
    return [
      icp.missing === "skip"
        ? "A criterion whose value is missing is left out of that account's math."
        : "A criterion whose value is missing counts as not met.",
      icp.mustMode === "cap"
        ? "An account that fails a must-have cannot score above " + icp.cap + "."
        : "An account that fails a must-have is Not a fit.",
      "Cut-offs: A from " + icp.tiers.a + ", B from " + icp.tiers.b + ", C from " + icp.tiers.c + ". Below " + icp.tiers.c + " is Not a fit.",
    ];
  }

  // The backtest as Markdown: the win rate in each tier and for each
  // criterion, with the counts and the notes about groups too small to read.
  // `backtest` is what run in backtest.js returns.
  function backtestLines(backtest) {
    var out = ["**Backtest against the column " + esc(backtest.column, 120) + "**", "", backtest.headline, ""];
    out.push("| Tier | Accounts | With an outcome | Won | Lost | Win rate | Note |", "|---|---|---|---|---|---|---|");
    backtest.tiers.forEach(function (entry) {
      out.push(
        "| " + entry.tier + " | " + entry.accounts + " | " + entry.decided + " | " + entry.won + " | " + entry.lost + " | " +
          (entry.rate === null ? "None" : entry.rate + "%") + " | " + entry.note + " |"
      );
    });
    out.push("", backtest.verdict.text, "");
    if (backtest.criteria.length > 0 && backtest.decided > 0) {
      if (backtest.warning !== "") out.push(backtest.warning, "");
      out.push("| Criterion | Won when met | Won when not met | Gap | Note |", "|---|---|---|---|---|");
      backtest.criteria.forEach(function (row) {
        out.push(
          "| " + esc(row.label, 400) + (row.role === "disqualify" ? " (disqualifier)" : "") + " | " + row.metText + " | " + row.notMetText + " | " + row.gapText + " | " + row.note + " |"
        );
      });
      out.push("");
    }
    out.push(backtest.note, "");
    return out;
  }

  // One account's entries from the missing data report as one line, such as
  // "employees is between 50 and 500 (blank cell); country is one of: US (column not mapped)".
  function missingText(entries) {
    return (entries || [])
      .map(function (entry) {
        return entry.label + " (" + entry.why + ")";
      })
      .join("; ");
  }

  // The missing data report as Markdown: for each criterion how many
  // accounts could not be checked on it and why, then the accounts it
  // touches, best first. `missing` is what missingReport in rules.js returns.
  function missingLines(result, context) {
    var missing = context.missing;
    var out = ["**Missing data by criterion**", ""];
    if (missing.checks === 0) {
      out.push("Every criterion could be checked for every account.", "");
      return out;
    }
    out.push(
      missing.affected + " of " + plural(missing.total, "account", "accounts") + " " + (missing.affected === 1 ? "has" : "have") +
        " at least one criterion that could not be checked. " +
        (context.icp.missing === "skip" ? "Each one is left out of that account's math." : "Each one counts as not met.") +
        " A disqualifier that could not be checked does not disqualify.",
      ""
    );
    out.push("| Criterion | Could not be checked | Column not mapped | Blank cell | Unreadable value |", "|---|---|---|---|---|");
    missing.criteria.forEach(function (row) {
      out.push(
        "| " + esc(row.label, 400) + (row.role === "disqualify" ? " (disqualifier)" : "") + " | " + row.missing + " of " + row.total + " | " + row.nocolumn + " | " + row.blank + " | " + row.unreadable + " |"
      );
    });
    out.push("");
    var rows = result.order.filter(function (row) {
      return missing.accounts[row] && missing.accounts[row].length > 0;
    });
    var listed = rows.slice(0, MISSING_TOP);
    out.push(
      rows.length > listed.length
        ? "**The first " + listed.length + " of " + rows.length + " accounts with a criterion that could not be checked, best first.** The scored CSV lists every one."
        : "**The " + plural(rows.length, "account", "accounts") + " with a criterion that could not be checked, best first**",
      ""
    );
    out.push("| Account | Criteria not checked |", "|---|---|");
    listed.forEach(function (row) {
      var parts = missing.accounts[row].map(function (entry) {
        return esc(entry.label, 400) + " (" + entry.why + ")";
      });
      out.push("| " + esc(accountName(context.table, context.nameIndex, row), 80) + " | " + parts.join("; ") + " |");
    });
    out.push("");
    return out;
  }

  // `context` holds { icp, table, nameIndex, lines, tiers, noScore, ai, backtest, missing }.
  //   missing  undefined, or what missingReport in rules.js returns
  //   backtest null, or what run in backtest.js returns
  //   lines    the profile in plain words, from describeIcp
  //   tiers    the tier names in order
  //   ai       a list with one entry for each row: null or { score, reason, angle }
  function buildSummary(result, context) {
    var icp = context.icp;
    var ai = context.ai || [];
    var out = ["## " + TITLE + (icp.name ? ": " + esc(icp.name, 80) : ""), ""];
    out.push(plural(result.total, "account", "accounts") + " scored against " + plural(result.usable, "criterion", "criteria") + ".", "");

    out.push("| Tier | Accounts | Share |", "|---|---|---|");
    context.tiers.concat(result.counts[context.noScore] > 0 ? [context.noScore] : []).forEach(function (tier) {
      var count = result.counts[tier];
      out.push("| " + tier + " | " + count + " | " + (result.total > 0 ? Math.round((100 * count) / result.total) : 0) + "% |");
    });
    out.push("");

    out.push("**The profile**", "");
    if (context.lines.length === 0) out.push("- No criteria yet.");
    context.lines.forEach(function (line) {
      out.push("- " + esc(line, 400));
    });
    out.push("");
    settingLines(icp).forEach(function (line) {
      out.push(line);
    });
    out.push("");

    var top = result.order.slice(0, TOP);
    if (top.length > 0) {
      out.push("**Top " + top.length + " of " + result.total + "**", "");
      out.push("| # | Account | Score | Tier | Criteria met | Missing fields |", "|---|---|---|---|---|---|");
      top.forEach(function (row, index) {
        var account = result.accounts[row];
        out.push(
          "| " + (index + 1) + " | " + esc(accountName(context.table, context.nameIndex, row), 80) + " | " + scoreText(account) + " | " + account.tier + " | " +
            account.metCount + " of " + account.counted + " | " + (account.missing.length ? esc(account.missing.join(", "), 200) : "None") + " |"
        );
      });
      out.push("");
    }

    if (result.coverage.length > 0) {
      out.push("**Data coverage**", "");
      out.push("| Column | Accounts missing it |", "|---|---|");
      result.coverage.forEach(function (entry) {
        var text = entry.found ? entry.missing + " of " + entry.total : "Column not in this file";
        if (entry.found && entry.unreadable > 0) text += " (" + entry.unreadable + " not a number)";
        out.push("| " + esc(entry.column, 120) + " | " + text + " |");
      });
      out.push("");
    }

    if (context.missing && result.usable > 0) missingLines(result, context).forEach(function (line) {
      out.push(line);
    });

    if (context.backtest && context.backtest.ok) backtestLines(context.backtest).forEach(function (line) {
      out.push(line);
    });

    var withAi = result.order.filter(function (row) {
      return ai[row];
    });
    if (withAi.length > 0) {
      out.push("**AI reasons for " + plural(withAi.length, "account", "accounts") + "**", "");
      out.push("| Account | Rules score | AI score | Reason | Opening angle |", "|---|---|---|---|---|");
      withAi.forEach(function (row) {
        out.push(
          "| " + esc(accountName(context.table, context.nameIndex, row), 80) + " | " + scoreText(result.accounts[row]) + " | " + ai[row].score + " | " +
            esc(ai[row].reason, 420) + " | " + esc(ai[row].angle, 260) + " |"
        );
      });
      out.push("", AI_NOTE, "");
    }

    out.push(DISCLAIMER);
    return out.join("\n");
  }

  // The header row of the download: the file's own names, then the added
  // ones. An added name that the file, or an earlier added column, already
  // uses gets " (2)", then " (3)", until it is free, so no two columns of
  // the download share a name. Capitals do not make a name different. The
  // file's own names are never changed.
  function addedHeaders(headers, added) {
    var taken = {};
    headers.forEach(function (name) {
      taken[" " + String(name).toLowerCase()] = true;
    });
    return headers.concat(
      added.map(function (name) {
        var unique = name;
        for (var n = 2; taken[" " + unique.toLowerCase()] === true; n++) unique = name + " (" + n + ")";
        taken[" " + unique.toLowerCase()] = true;
        return unique;
      })
    );
  }

  // The rows of the download: every original column, then the score columns,
  // then the criteria that could not be checked when the missing data report
  // is given, then what the outcome counted as when a backtest is on, then the AI
  // columns when at least one account has an AI result. Rows stay
  // in the order of the file, so the download lines up with the original.
  function buildCsvRows(result, context) {
    var ai = context.ai || [];
    var anyAi = ai.some(function (entry) {
      return Boolean(entry);
    });
    var backtest = context.backtest && context.backtest.ok ? context.backtest : null;
    var missing = context.missing ? context.missing : null;
    var rows = [addedHeaders(context.table.headers, SCORE_HEADERS.concat(missing ? [MISSING_HEADER] : [], backtest ? [BACKTEST_HEADER] : [], anyAi ? AI_HEADERS : []))];
    context.table.rows.forEach(function (cells, row) {
      var account = result.accounts[row];
      var line = cells.concat([
        account.score === null ? "" : account.score,
        account.tier,
        account.metCount + " of " + account.counted + (account.met.length ? ": " + account.met.join("; ") : ""),
        account.notMet.join("; "),
        account.missing.join("; "),
        notes(account),
      ]);
      if (missing) line.push(missingText(missing.accounts[row]));
      if (backtest) line.push(backtest.outcomes[row] === "won" ? "Won" : backtest.outcomes[row] === "lost" ? "Lost" : "Left out");
      if (anyAi) line = line.concat(ai[row] ? [ai[row].score, ai[row].reason, ai[row].angle] : ["", "", ""]);
      rows.push(line);
    });
    return rows;
  }

  var api = {
    TITLE: TITLE,
    TOP: TOP,
    DISCLAIMER: DISCLAIMER,
    AI_NOTE: AI_NOTE,
    SCORE_HEADERS: SCORE_HEADERS,
    AI_HEADERS: AI_HEADERS,
    BACKTEST_HEADER: BACKTEST_HEADER,
    MISSING_HEADER: MISSING_HEADER,
    MISSING_TOP: MISSING_TOP,
    missingText: missingText,
    escapeMarkdown: escapeMarkdown,
    accountName: accountName,
    notes: notes,
    settingLines: settingLines,
    addedHeaders: addedHeaders,
    buildSummary: buildSummary,
    buildCsvRows: buildCsvRows,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
