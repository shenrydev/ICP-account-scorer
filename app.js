// Connects the page to the scoring rules. Reads the CSV, builds the profile
// editor, scores every account with rules.js and writes the results.
// Nothing here stores anything, and nothing here makes a request: the one
// place that can is net.js, and only after Send is pressed in the AI section.
(function () {
  "use strict";

  var Csv = window.IcpScorerCsv;
  var Rules = window.IcpScorerRules;
  var Sample = window.IcpScorerSample;
  var Share = window.IcpScorerShare;
  var Profile = window.IcpScorerProfile;
  var Backtest = window.IcpScorerBacktest;
  var Compare = window.IcpScorerCompare;
  var Report = window.IcpScorerReport;
  var Ai = window.IcpScorerAi;
  var Net = window.IcpScorerNet;
  var Chart = window.IcpScorerChart;

  var CSV_NAME = "icp-account-scorer-results.csv";
  var PROFILE_NAME = Profile.FILE_NAME;
  var CHANGES_NAME = Compare.FILE_NAME;
  // How many accounts the table shows at first, and adds each time.
  var PAGE = 50;

  // Everything the page knows. All of it is gone on reload.
  var table = null;
  var nameIndex = -1;
  var icp = Rules.blankIcp();
  var result = null;
  var sortKey = "rank";
  var sortUp = true;
  var shown = PAGE;
  var columnNotes = {};

  // The backtest. `outcomeIndex` is the position of the column that says won
  // or lost, or -1 for none. `outcomeSides` holds "won", "lost" or "skip"
  // for each value in `outcomeValues.values`, by position.
  var outcomeIndex = -1;
  var outcomeValues = null;
  var outcomeSides = [];
  var backtest = null;
  // The missing data report for the loaded file, from Rules.missingReport.
  var missing = null;
  // The weights the backtest suggests, from Backtest.suggestWeights.
  var suggestion = null;
  // The holdout check, from Backtest.holdout: weights fitted on one part of
  // the accounts with an outcome and counted on the other.
  var holdout = null;
  // The earlier scored file, from Compare.readEarlier, the column of the
  // file on the page that accounts are matched on, and the comparison.
  var earlier = null;
  var matchColumn = -1;
  var comparison = null;

  // The AI mode. `aiResults` and `aiNotes` hold one entry for each row.
  var aiResults = [];
  var aiNotes = [];
  var ticked = [];
  var aiColumns = [];
  var aiColumnsTouched = false;
  var previewPlan = null;
  var active = null;
  var runToken = 0;

  // The API key. It lives in this one variable and in its own input, and
  // nowhere else. It is handed to Ai.buildRequest and to nothing else.
  var apiKey = "";

  function byId(id) {
    return document.getElementById(id);
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function empty(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  function cut(text, limit) {
    return text.length > limit ? text.slice(0, limit) + "..." : text;
  }

  function setStatus(id, text) {
    var status = byId(id);
    status.textContent = text;
    setTimeout(function () {
      if (status.textContent === text) status.textContent = "";
    }, 5000);
  }

  function showError(id, text) {
    var node = byId(id);
    node.textContent = text;
    node.hidden = false;
  }

  function hideError(id) {
    var node = byId(id);
    node.textContent = "";
    node.hidden = true;
  }

  // Fills a select with [value, words] pairs and picks one.
  function fillSelect(select, options, current) {
    empty(select);
    options.forEach(function (pair) {
      var option = make("option", "", pair[1]);
      option.value = pair[0];
      if (pair[0] === current) option.selected = true;
      select.appendChild(option);
    });
    select.value = current;
  }

  // A labelled control in the same shape the page uses everywhere.
  function field(labelText, control, id, className) {
    var box = make("div", "field" + (className ? " " + className : ""));
    var label = make("label", "", labelText);
    label.setAttribute("for", id);
    control.id = id;
    box.appendChild(label);
    box.appendChild(control);
    return box;
  }

  // ---- Loading accounts -------------------------------------------------

  function resetAi() {
    runToken++;
    if (active) active.stop();
    active = null;
    aiResults = [];
    aiNotes = [];
    ticked = [];
    aiColumnsTouched = false;
    aiColumns = [];
    invalidatePreview();
    byId("ai-progress").textContent = "";
    hideError("ai-error");
    setRunning(false);
  }

  // Takes CSV text from a file, the paste box or the example.
  function loadText(text, name) {
    var parsed = Csv.parse(text);
    if (!parsed.ok) {
      showError("load-error", parsed.message);
      return false;
    }
    hideError("load-error");
    resetAi();
    table = { headers: parsed.headers, rows: parsed.rows, name: cut(String(name).replace(/\s+/g, " ").trim(), 80), truncated: parsed.truncated };
    var guess = Rules.guessColumns(table.headers).name;
    nameIndex = guess === null ? 0 : table.headers.indexOf(guess);
    columnNotes = {};
    shown = PAGE;
    sortKey = "rank";
    sortUp = true;
    setOutcomeColumn(Backtest.guessColumn(table.headers));
    matchColumn = earlier === null ? -1 : Compare.guessKey(table.headers, earlier.headers, nameIndex);
    renderLoad();
    renderEditor();
    recompute();
    return true;
  }

  function renderLoad() {
    var info = byId("file-info");
    info.hidden = table === null;
    byId("name-field").hidden = table === null;
    byId("outcome-field").hidden = table === null;
    renderOutcome();
    if (table === null) {
      info.textContent = "";
      empty(byId("name-column"));
      empty(byId("outcome-column"));
      return;
    }
    var text = plural(table.rows.length, "account", "accounts") + " and " + plural(table.headers.length, "column", "columns") + " loaded from " + table.name + ".";
    if (table.truncated) text += " The file has more than " + Csv.LIMITS.rows + " accounts. Only the first " + Csv.LIMITS.rows + " were loaded.";
    info.textContent = text;
    fillSelect(
      byId("name-column"),
      table.headers.map(function (header, index) {
        return [String(index), header];
      }),
      String(nameIndex)
    );
    fillSelect(
      byId("outcome-column"),
      [["-1", "None"]].concat(
        table.headers.map(function (header, index) {
          return [String(index), header];
        })
      ),
      String(outcomeIndex)
    );
  }

  // ---- The backtest's column and values ---------------------------------

  // Picks the outcome column and makes a first guess at what each of its
  // values counts as. -1 turns the backtest off.
  function setOutcomeColumn(position) {
    outcomeIndex = table !== null && Math.floor(position) === position && position >= 0 && position < table.headers.length ? position : -1;
    outcomeValues = outcomeIndex === -1 ? null : Backtest.listValues(table.rows, outcomeIndex);
    outcomeSides = outcomeValues === null ? [] : outcomeValues.values.map(function (entry) {
      return Backtest.guessSide(entry.folded);
    });
  }

  // The folded values on one side of the picker.
  function outcomeList(side) {
    if (outcomeValues === null) return [];
    return outcomeValues.values
      .filter(function (entry, index) {
        return outcomeSides[index] === side;
      })
      .map(function (entry) {
        return entry.folded;
      });
  }

  // One labelled choice for each value seen in the outcome column.
  function renderOutcome() {
    var box = byId("outcome-values");
    var list = byId("outcome-list");
    empty(list);
    box.hidden = outcomeValues === null;
    if (outcomeValues === null) {
      byId("outcome-values-help").textContent = "";
      return;
    }
    outcomeValues.values.forEach(function (entry, index) {
      var select = make("select");
      fillSelect(
        select,
        Backtest.SIDES.map(function (side) {
          return [side, Backtest.SIDE_LABELS[side]];
        }),
        outcomeSides[index]
      );
      select.addEventListener("change", function () {
        if (Backtest.SIDES.indexOf(select.value) !== -1) outcomeSides[index] = select.value;
        recompute();
      });
      list.appendChild(field("\"" + cut(entry.text, 60) + "\" (" + plural(entry.count, "account", "accounts") + ")", select, "outcome-value-" + index));
    });
    var help = outcomeValues.values.length === 0 ? "Every cell in this column is blank, so there is nothing to backtest." : "A first guess from the words. Change any that are wrong.";
    help += " " + plural(outcomeValues.blank, "blank cell is", "blank cells are") + " always left out.";
    if (outcomeValues.unlisted > 0)
      help += " This column has " + plural(outcomeValues.unlisted, "more value", "more values") + " in " + plural(outcomeValues.unlistedCount, "account", "accounts") +
        " that are not listed here and are left out. Only the " + Backtest.MAX_VALUES + " most common are listed.";
    byId("outcome-values-help").textContent = help;
  }

  // ---- The profile editor -----------------------------------------------

  // What a column holds, worked out once for each column of a file.
  function columnNote(position) {
    if (!columnNotes[position]) columnNotes[position] = Rules.profileColumn(table.rows, position);
    return columnNotes[position];
  }

  // The line under a criterion: what is still needed, or a hint about the column.
  function hintFor(index) {
    var criterion = icp.criteria[index];
    var reason = Rules.incompleteReason(criterion);
    var low = byId("c" + index + "-min");
    var high = byId("c" + index + "-max");
    if (low && low.value.trim() !== "" && Rules.parseNumber(low.value) === null) return { text: "The lowest value is not a number.", warn: true };
    if (high && high.value.trim() !== "" && Rules.parseNumber(high.value) === null) return { text: "The highest value is not a number.", warn: true };
    var weight = byId("c" + index + "-weight");
    if (weight && !validWeight(weight.value)) return { text: "The weight must be a number from 0 to " + Rules.LIMITS.weight + ". Still using " + criterion.weight + ".", warn: true };
    if (reason !== "") return { text: reason + " This criterion is not used until then.", warn: true };
    if (table === null) return { text: "", warn: false };
    var position = Rules.matchHeader(table.headers, criterion.column);
    if (position === -1) return { text: "This file has no column called \"" + cut(criterion.column, 60) + "\". Every account counts as missing it.", warn: true };
    var note = columnNote(position);
    if (criterion.op === "between") return note.numeric || note.filled === 0 ? { text: "", warn: false } : { text: "Most cells in this column are not numbers.", warn: true };
    if (criterion.op === "notblank" || note.values.length === 0) return { text: "", warn: false };
    return { text: "Seen in this column: " + cut(note.values.join(", "), 200) + (note.distinct > note.values.length ? ", and more." : "."), warn: false };
  }

  function updateHint(index) {
    var node = byId("c" + index + "-hint");
    if (!node) return;
    var hint = hintFor(index);
    node.textContent = hint.text;
    node.className = hint.warn ? "help warn" : "help";
  }

  function validWeight(text) {
    var number = Number(text);
    return String(text).trim() !== "" && isFinite(number) && number >= 0 && number <= Rules.LIMITS.weight;
  }

  function textInput(value, mode) {
    var input = make("input");
    input.type = "text";
    input.value = value;
    input.autocomplete = "off";
    input.spellcheck = false;
    if (mode) input.inputMode = mode;
    return input;
  }

  // One criterion as a group of labelled controls.
  function criterionBox(criterion, index) {
    var box = make("fieldset", "criterion");
    box.appendChild(make("legend", "", "Criterion " + (index + 1)));
    var grid = make("div", "criterion-grid");
    var prefix = "c" + index + "-";

    var position = table ? Rules.matchHeader(table.headers, criterion.column) : -1;
    var options = table
      ? table.headers.map(function (header) {
          return [header, header];
        })
      : [];
    var current = position >= 0 ? table.headers[position] : criterion.column;
    if (position === -1) options.unshift([criterion.column, criterion.column === "" ? "Pick a column" : criterion.column + " (not in this file)"]);
    var column = make("select");
    fillSelect(column, options, current);
    column.addEventListener("change", function () {
      criterion.column = column.value;
      changed(true, prefix + "column");
    });
    grid.appendChild(field("Column", column, prefix + "column"));

    var op = make("select");
    fillSelect(
      op,
      Rules.OPS.map(function (name) {
        return [name, Rules.OP_LABELS[name]];
      }),
      criterion.op
    );
    op.addEventListener("change", function () {
      if (Rules.OPS.indexOf(op.value) !== -1) criterion.op = op.value;
      changed(true, prefix + "op");
    });
    grid.appendChild(field("Check", op, prefix + "op"));

    if (criterion.op === "between") {
      var low = textInput(criterion.min === null ? "" : String(criterion.min), "decimal");
      var high = textInput(criterion.max === null ? "" : String(criterion.max), "decimal");
      low.addEventListener("input", function () {
        criterion.min = low.value.trim() === "" ? null : Rules.parseNumber(low.value);
        changed(false);
        updateHint(index);
      });
      high.addEventListener("input", function () {
        criterion.max = high.value.trim() === "" ? null : Rules.parseNumber(high.value);
        changed(false);
        updateHint(index);
      });
      grid.appendChild(field("Lowest (blank for no limit)", low, prefix + "min"));
      grid.appendChild(field("Highest (blank for no limit)", high, prefix + "max"));
    } else if (criterion.op !== "notblank") {
      var terms = textInput(criterion.terms.join(", "));
      terms.addEventListener("input", function () {
        criterion.terms = Rules.splitTerms(terms.value)
          .slice(0, Rules.LIMITS.terms)
          .map(function (term) {
            return term.slice(0, Rules.LIMITS.text);
          });
        changed(false);
        updateHint(index);
      });
      grid.appendChild(field("Values, separated by commas", terms, prefix + "terms", "wide"));
    }

    var role = make("select");
    fillSelect(
      role,
      Rules.ROLES.map(function (name) {
        return [name, Rules.ROLE_LABELS[name]];
      }),
      criterion.role
    );
    role.addEventListener("change", function () {
      if (Rules.ROLES.indexOf(role.value) !== -1) criterion.role = role.value;
      changed(true, prefix + "role");
    });
    grid.appendChild(field("Kind", role, prefix + "role"));

    if (criterion.role !== "disqualify") {
      var weight = make("input");
      weight.type = "number";
      weight.min = "0";
      weight.max = String(Rules.LIMITS.weight);
      weight.step = "any";
      weight.inputMode = "decimal";
      weight.autocomplete = "off";
      weight.value = String(criterion.weight);
      weight.addEventListener("input", function () {
        if (validWeight(weight.value)) criterion.weight = Number(weight.value);
        changed(false);
        updateHint(index);
      });
      grid.appendChild(field("Weight", weight, prefix + "weight", "narrow"));
    }
    box.appendChild(grid);

    var hint = make("p", "help");
    hint.id = prefix + "hint";
    box.appendChild(hint);

    var remove = make("button", "button button-small", "Remove");
    remove.type = "button";
    remove.id = prefix + "remove";
    remove.setAttribute("aria-label", "Remove criterion " + (index + 1));
    remove.addEventListener("click", function () {
      icp.criteria.splice(index, 1);
      changed(true, "add-criterion");
    });
    box.appendChild(remove);
    return box;
  }

  function renderEditor() {
    var list = byId("criteria");
    empty(list);
    icp.criteria.forEach(function (criterion, index) {
      list.appendChild(criterionBox(criterion, index));
    });
    icp.criteria.forEach(function (criterion, index) {
      updateHint(index);
    });
    var none = byId("criteria-empty");
    none.hidden = icp.criteria.length > 0;
    none.textContent = table === null ? "No criteria yet. Load a file, then add one." : "No criteria yet. Add one to see scores.";
  }

  // Puts the profile's settings into their inputs, after a load or a clear.
  function syncProfileInputs() {
    byId("icp-name").value = icp.name;
    byId("icp-description").value = icp.description;
    byId("missing").value = icp.missing;
    byId("must-mode").value = icp.mustMode;
    byId("cap").value = String(icp.cap);
    byId("cap-field").hidden = icp.mustMode !== "cap";
    byId("tier-a").value = String(icp.tiers.a);
    byId("tier-b").value = String(icp.tiers.b);
    byId("tier-c").value = String(icp.tiers.c);
    hideError("tier-error");
    byId("print-name").textContent = icp.name;
  }

  // Called after any edit to the profile. `rebuild` redraws the editor, for
  // edits that change which controls a criterion has.
  function changed(rebuild, focusId) {
    invalidatePreview();
    if (rebuild) {
      renderEditor();
      var target = focusId ? byId(focusId) : null;
      if (target) target.focus();
    }
    recompute();
  }

  function addCriterion() {
    if (table === null) {
      setStatus("profile-status", "Load accounts first, so there are columns to pick from.");
      return;
    }
    if (icp.criteria.length >= Rules.LIMITS.criteria) {
      setStatus("profile-status", "A profile can hold " + Rules.LIMITS.criteria + " criteria at most.");
      return;
    }
    // The first column that is not the account name, is not the outcome and is not used yet.
    var used = icp.criteria.map(function (criterion) {
      return Rules.matchHeader(table.headers, criterion.column);
    });
    var position = -1;
    for (var i = 0; i < table.headers.length; i++) {
      if (i !== nameIndex && i !== outcomeIndex && used.indexOf(i) === -1) {
        position = i;
        break;
      }
    }
    if (position === -1) position = 0;
    var criterion = Rules.blankCriterion(table.headers[position]);
    var note = columnNote(position);
    criterion.op = note.numeric ? "between" : note.distinct <= 12 ? "oneof" : "contains";
    icp.criteria.push(criterion);
    changed(true, "c" + (icp.criteria.length - 1) + "-column");
  }

  // ---- Results ----------------------------------------------------------

  function context() {
    return { icp: icp, table: table, nameIndex: nameIndex, lines: Rules.describeIcp(icp), tiers: Rules.TIERS, noScore: Rules.NO_SCORE, ai: aiResults, backtest: backtest, missing: missing };
  }

  // Counts the win rate by tier and by criterion, when a column is picked.
  function runBacktest() {
    if (result === null || result.usable === 0 || outcomeIndex === -1) return null;
    var circular = icp.criteria.some(function (criterion) {
      return Rules.incompleteReason(criterion) === "" && Rules.matchHeader(table.headers, criterion.column) === outcomeIndex;
    });
    return Backtest.run(result, table, outcomeIndex, outcomeList("won"), outcomeList("lost"), { tiers: Rules.TIERS, noScore: Rules.NO_SCORE, circular: circular });
  }

  // The weights the backtest's counts suggest, by a rule the page states.
  // Pure arithmetic on the counts and the weights in use: nothing is sent.
  function runSuggestion() {
    if (backtest === null || !backtest.ok || backtest.decided === 0) return null;
    var circular = [];
    icp.criteria.forEach(function (criterion, index) {
      if (Rules.incompleteReason(criterion) === "" && Rules.matchHeader(table.headers, criterion.column) === outcomeIndex) circular.push(index);
    });
    return Backtest.suggestWeights(
      backtest,
      icp.criteria.map(function (criterion) {
        return criterion.weight;
      }),
      { circular: circular }
    );
  }

  // The positions of the criteria that check the outcome column itself.
  function circularList() {
    var circular = [];
    icp.criteria.forEach(function (criterion, index) {
      if (Rules.incompleteReason(criterion) === "" && Rules.matchHeader(table.headers, criterion.column) === outcomeIndex) circular.push(index);
    });
    return circular;
  }

  // The holdout check: the same rule as the suggestion, fitted on one part
  // of the accounts and counted on the other. Arithmetic only: nothing is
  // sent, and the scores it works out for other weights stay in this call.
  function runHoldout() {
    if (suggestion === null) return null;
    var circular = circularList();
    return Backtest.holdout({
      result: result,
      table: table,
      index: outcomeIndex,
      won: outcomeList("won"),
      lost: outcomeList("lost"),
      options: { tiers: Rules.TIERS, noScore: Rules.NO_SCORE, circular: circular.length > 0 },
      weights: icp.criteria.map(function (criterion) {
        return criterion.weight;
      }),
      circular: circular,
      share: byId("holdout-share").value,
      seed: byId("holdout-seed").value,
      rescore: function (weights) {
        return Rules.scoreAll(Rules.withWeights(icp, weights), table);
      },
    });
  }

  // The accounts on the page beside the earlier scored file, when one is loaded.
  function runComparison() {
    if (earlier === null || result === null || result.usable === 0) return null;
    return Compare.compare({ table: table, result: result, nameIndex: nameIndex, keyIndex: matchColumn, earlier: earlier, tiers: Rules.TIERS, noScore: Rules.NO_SCORE });
  }

  function recompute() {
    result = table === null ? null : Rules.scoreAll(icp, table);
    missing = result === null ? null : Rules.missingReport(result);
    backtest = runBacktest();
    suggestion = runSuggestion();
    holdout = runHoldout();
    comparison = runComparison();
    if (!aiColumnsTouched) renderAiColumns();
    renderResults();
    updatePlanNote();
  }

  function hasScores() {
    return result !== null && result.usable > 0;
  }

  function share(count, total) {
    return total > 0 ? Math.round((100 * count) / total) + "%" : "0%";
  }

  function tierClass(tier) {
    return "tier tier-" + (tier === "A" ? "a" : tier === "B" ? "b" : tier === "C" ? "c" : "none");
  }

  // Adds a table row. `lastClass` and `firstClass` are for cells of words.
  function addRow(body, cells, lastClass, firstClass) {
    var row = make("tr");
    cells.forEach(function (text, index) {
      var cell = make(index === 0 ? "th" : "td", index === 0 ? firstClass || "" : index === cells.length - 1 ? lastClass || "" : "", text);
      if (index === 0) cell.setAttribute("scope", "row");
      row.appendChild(cell);
    });
    body.appendChild(row);
  }

  function renderTiers() {
    var names = Rules.TIERS.concat(result.counts[Rules.NO_SCORE] > 0 ? [Rules.NO_SCORE] : []);
    Chart.draw(
      byId("chart"),
      names.map(function (name) {
        return { name: name, count: result.counts[name] };
      }),
      result.total
    );
    var ranges = {
      A: icp.tiers.a + " to 100",
      B: icp.tiers.b + " to " + (icp.tiers.a - 1),
      C: icp.tiers.c + " to " + (icp.tiers.b - 1),
      "Not a fit": icp.tiers.c > 0 ? "0 to " + (icp.tiers.c - 1) + ", or ruled out" : "Ruled out",
    };
    ranges[Rules.NO_SCORE] = "Nothing to check";
    var body = byId("tier-rows");
    empty(body);
    names.forEach(function (name) {
      addRow(body, [name, ranges[name], String(result.counts[name]), share(result.counts[name], result.total)]);
    });
  }

  function renderCoverage() {
    byId("coverage-note").textContent =
      (icp.missing === "skip"
        ? "A criterion whose value is missing is left out of that account's math."
        : "A criterion whose value is missing counts as not met.") + " You can change this in the settings.";
    var body = byId("coverage-rows");
    empty(body);
    result.coverage.forEach(function (entry) {
      var text = entry.found ? entry.missing + " of " + entry.total : "Column not in this file";
      if (entry.found && entry.unreadable > 0) text += " (" + entry.unreadable + " not a number)";
      addRow(body, [entry.column, text, entry.found ? share(entry.missing, entry.total) : "100%"]);
    });
  }

  // For each criterion, how many accounts could not be checked on it and why.
  function renderMissing() {
    var body = byId("missing-rows");
    empty(body);
    byId("missing-wrap").hidden = missing.checks === 0;
    byId("missing-note").textContent =
      missing.checks === 0
        ? "Every criterion could be checked for every account."
        : missing.affected + " of " + plural(missing.total, "account", "accounts") + " " + (missing.affected === 1 ? "has" : "have") +
          " at least one criterion that could not be checked. " +
          (icp.missing === "skip" ? "Each one is left out of that account's math." : "Each one counts as not met.") +
          " \"Why\" under an account names which criteria and the reason, and the download has them in the column \"" + Report.MISSING_HEADER + "\".";
    missing.criteria.forEach(function (row) {
      addRow(body, [row.label + (row.role === "disqualify" ? " (disqualifier)" : ""), row.missing + " of " + row.total, String(row.nocolumn), String(row.blank), String(row.unreadable)], "", "wrap");
    });
  }

  function renderBacktest() {
    var box = byId("backtest");
    box.hidden = backtest === null;
    if (backtest === null) return;
    var tierBody = byId("backtest-tier-rows");
    var criteriaBody = byId("backtest-criteria-rows");
    empty(tierBody);
    empty(criteriaBody);
    byId("backtest-tables").hidden = !backtest.ok;
    if (!backtest.ok) {
      // A column is picked but there is nothing to count yet.
      byId("backtest-headline").textContent = backtest.message;
      byId("backtest-verdict").textContent = "";
      byId("backtest-note").textContent = "";
      return;
    }
    byId("backtest-headline").textContent = "Checked against the column \"" + cut(backtest.column, 60) + "\". " + backtest.headline;
    byId("backtest-verdict").textContent = backtest.verdict.text;
    backtest.tiers.forEach(function (entry) {
      addRow(tierBody, [entry.tier, String(entry.accounts), String(entry.decided), String(entry.won), String(entry.lost), entry.rate === null ? "None" : entry.rate + "%", entry.note], "wrap");
    });
    byId("backtest-warning").hidden = backtest.warning === "";
    byId("backtest-warning").textContent = backtest.warning;
    byId("backtest-criteria-wrap").hidden = backtest.decided === 0 || backtest.criteria.length === 0;
    backtest.criteria.forEach(function (row) {
      addRow(criteriaBody, [row.label + (row.role === "disqualify" ? " (disqualifier)" : ""), row.metText, row.notMetText, row.gapText, row.note], "wrap", "wrap");
    });
    byId("backtest-note").textContent = backtest.note;
  }

  // The proposal beside the weights in use, with the arithmetic for each.
  // It is only ever a proposal: the profile changes when the button is pressed.
  function renderSuggestion() {
    var box = byId("suggest");
    var body = byId("suggest-rows");
    empty(body);
    box.hidden = suggestion === null;
    if (suggestion === null) return;
    byId("suggest-body").hidden = !suggestion.ok;
    byId("suggest-accept").disabled = !suggestion.ok || suggestion.changes === 0;
    if (!suggestion.ok) {
      byId("suggest-message").textContent = suggestion.message;
      return;
    }
    byId("suggest-message").textContent =
      suggestion.changes === 0
        ? "The weights in use already match what this rule suggests."
        : "A proposal for " + plural(suggestion.changes, "weight", "weights") + ", worked out from your own outcomes. It is not applied until you press the button.";
    byId("suggest-warning").textContent = suggestion.warning;
    byId("suggest-rule").textContent = suggestion.rule + " Here the largest gap is " + suggestion.top + " points and the largest weight in use is " + suggestion.scale + ".";
    suggestion.rows.forEach(function (row) {
      addRow(
        body,
        [
          row.label + (row.role === "must" ? " (must have)" : ""),
          String(row.current),
          row.kind === "compared" ? String(row.suggested) + (row.changed ? "" : " (no change)") : String(row.suggested) + " (kept)",
          row.counts + ". " + (row.kind === "compared" ? row.math + "." : row.note),
        ],
        "wrap",
        "wrap"
      );
    });
  }

  // Puts the suggested weights into the profile. Only this and the holdout's
  // button below, on a press, ever change a weight the user did not type.
  function acceptSuggestion() {
    if (suggestion === null || !suggestion.ok || suggestion.changes === 0) return;
    var count = applyWeights(suggestion.rows);
    changed(true);
    setStatus("suggest-status", plural(count, "weight", "weights") + " changed. The scores and the backtest now use them. You can still edit any weight in step 2.");
  }

  // The one place a proposed weight is written into the profile.
  function applyWeights(rows) {
    var count = 0;
    rows.forEach(function (row) {
      var criterion = icp.criteria[row.index];
      if (!criterion || !row.changed || !validWeight(String(row.suggested))) return;
      criterion.weight = row.suggested;
      count++;
    });
    return count;
  }

  // Puts the weights fitted on the fit part into the profile, on a press.
  function acceptHoldout() {
    if (holdout === null || !holdout.ok || holdout.changes === 0) return;
    var count = applyWeights(holdout.rows);
    changed(true);
    setStatus("holdout-status", plural(count, "weight", "weights") + " changed to the ones fitted on the fit part. You can still edit any weight in step 2.");
  }

  // The holdout check: the split, the tiers on the test part beside the
  // same-accounts figure, the fitted weights and what it does not show.
  function renderHoldout() {
    var box = byId("holdout");
    var tierBody = byId("holdout-tier-rows");
    var weightBody = byId("holdout-weight-rows");
    var limits = byId("holdout-limits");
    empty(tierBody);
    empty(weightBody);
    empty(limits);
    box.hidden = holdout === null;
    if (holdout === null) return;
    byId("holdout-body").hidden = !holdout.ok;
    byId("holdout-accept").disabled = !holdout.ok || holdout.changes === 0;
    byId("holdout-message").className = !holdout.ok && holdout.invalid ? "error" : "body";
    if (!holdout.ok) {
      byId("holdout-message").textContent = holdout.message;
      return;
    }
    byId("holdout-message").textContent = holdout.splitText;
    holdout.tiers.forEach(function (row) {
      addRow(tierBody, [row.tier, row.testNow, row.testFitted, row.allNow, row.allFitted], "wrap");
    });
    byId("holdout-verdict").textContent = holdout.verdict;
    holdout.weights.forEach(function (row) {
      addRow(
        weightBody,
        [
          row.label + (row.role === "must" ? " (must have)" : ""),
          String(row.current),
          row.all === null ? "None" : String(row.all) + (row.allKind === "compared" ? "" : " (kept)"),
          String(row.suggested) + (row.kind === "compared" ? (row.changed ? "" : " (no change)") : " (kept)"),
          row.math,
        ],
        "wrap",
        "wrap"
      );
    });
    byId("holdout-rule").textContent = holdout.rule;
    byId("holdout-shows").textContent = holdout.shows;
    holdout.limits.forEach(function (line) {
      limits.appendChild(make("li", "", line));
    });
  }

  // ---- Changes since an earlier run -------------------------------------

  // Takes the text of an earlier scored CSV. It goes through the same CSV
  // reader as a file of accounts, and then every cell is only ever compared
  // as text or placed on the page as plain text. A refused file changes nothing.
  function loadEarlierText(text) {
    var read = Compare.readEarlier(Csv.parse(text, { maxColumns: Compare.MAX_COLUMNS }));
    if (!read.ok) {
      showError("compare-error", read.message + (earlier === null ? "" : " The earlier file read before it is still in use."));
      return false;
    }
    hideError("compare-error");
    earlier = read;
    matchColumn = table === null ? -1 : Compare.guessKey(table.headers, earlier.headers, nameIndex);
    recompute();
    setStatus("compare-status", "Earlier file read: " + plural(earlier.rows.length, "account", "accounts") + ".");
    return true;
  }

  function removeEarlier() {
    earlier = null;
    matchColumn = -1;
    comparison = null;
    byId("compare-file").value = "";
    hideError("compare-error");
  }

  function renderComparison() {
    var body = byId("compare-rows");
    empty(body);
    var select = byId("compare-key");
    byId("compare-key-field").hidden = earlier === null;
    byId("compare-body").hidden = comparison === null || !comparison.ok;
    if (earlier === null) {
      empty(select);
      return;
    }
    fillSelect(
      select,
      (matchColumn === -1 ? [["-1", "Pick a column"]] : []).concat(
        table.headers.map(function (header, index) {
          return [String(index), header];
        })
      ),
      String(matchColumn)
    );
    if (comparison === null) return;
    if (!comparison.ok) {
      showError("compare-error", comparison.message);
      return;
    }
    hideError("compare-error");
    byId("compare-headline").textContent = comparison.lines[0];
    byId("compare-left").textContent = comparison.lines.slice(1).join(" ");
    byId("compare-note").textContent = comparison.note;
    byId("compare-wrap").hidden = comparison.rows.length === 0;
    comparison.rows.slice(0, Compare.SHOWN).forEach(function (entry) {
      var label = entry.name !== "" && entry.name.toLowerCase() !== entry.key.toLowerCase() ? cut(entry.name, 80) + " (" + cut(entry.key, 60) + ")" : cut(entry.key, 80);
      addRow(
        body,
        [
          label,
          entry.what,
          entry.kind === "added" ? "" : entry.beforeScore === null ? "No score" : String(entry.beforeScore),
          entry.beforeTier,
          entry.kind === "gone" ? "" : entry.score === null ? "No score" : String(entry.score),
          entry.tier,
          Compare.deltaText(entry.delta),
        ],
        "",
        "wrap"
      );
    });
    byId("compare-shown").textContent =
      comparison.rows.length === 0
        ? "No account changed, and none is new or missing."
        : comparison.rows.length > Compare.SHOWN
          ? "Showing the first " + Compare.SHOWN + " of " + comparison.rows.length + " changes, tier moves first. The download has every one."
          : "Showing all " + plural(comparison.rows.length, "change", "changes") + ", tier moves first.";
    byId("compare-save").disabled = comparison.rows.length === 0;
  }

  function anyAi() {
    return aiResults.some(Boolean) || aiNotes.some(Boolean);
  }

  // The value a column sorts by. Blank scores go last either way.
  function sortValue(key, row) {
    var account = result.accounts[row];
    if (key === "account") return Report.accountName(table, nameIndex, row).toLowerCase();
    if (key === "score") return account.score;
    if (key === "tier") return Rules.tierRank(account.tier);
    if (key === "met") return account.metCount;
    if (key === "missing") return account.missing.length;
    if (key === "ai") return aiResults[row] ? aiResults[row].score : null;
    return null;
  }

  function sortedRows() {
    if (sortKey === "rank") return result.order;
    var position = {};
    result.order.forEach(function (row, index) {
      position[row] = index;
    });
    return result.order.slice().sort(function (x, y) {
      var a = sortValue(sortKey, x);
      var b = sortValue(sortKey, y);
      if (a === null && b === null) return position[x] - position[y];
      if (a === null) return 1;
      if (b === null) return -1;
      if (a < b) return sortUp ? -1 : 1;
      if (a > b) return sortUp ? 1 : -1;
      return position[x] - position[y];
    });
  }

  // One line of an account's breakdown, in plain words.
  function detailText(detail) {
    var word;
    if (detail.role === "disqualify") word = detail.outcome === "met" ? "Disqualifies" : detail.outcome === "missing" ? (detail.reason === "nocolumn" ? "No column in this file" : detail.unreadable ? "Not a number" : "Blank cell") + ", so it cannot disqualify" : "Does not disqualify";
    else if (detail.outcome === "met") word = "Met";
    else if (detail.outcome === "notmet") word = detail.role === "must" ? "Must-have not met" : "Not met";
    else word = (detail.reason === "nocolumn" ? "No column in this file" : detail.unreadable ? "Not a number" : "Blank cell") + (detail.counted ? ", counted as not met" : ", left out");
    var text = word + ": " + detail.label + ".";
    if (detail.value.trim() !== "") text += " Value: \"" + cut(detail.value.replace(/\s+/g, " ").trim(), 80) + "\".";
    if (detail.role !== "disqualify") text += " Weight " + detail.weight + ".";
    return text;
  }

  var COLUMNS = [
    { key: "account", label: "Account", up: true },
    { key: "score", label: "Score", up: false },
    { key: "tier", label: "Tier", up: true },
    { key: "met", label: "Criteria met", up: false },
    { key: "missing", label: "Missing fields", up: false },
  ];

  function renderAccounts() {
    var tickMode = byId("ai-select").value === "ticked";
    var showAi = anyAi();
    var head = byId("accounts-head");
    empty(head);
    var top = make("tr");
    if (tickMode) {
      var tickHead = make("th", "", "Send to AI");
      tickHead.setAttribute("scope", "col");
      top.appendChild(tickHead);
    }
    COLUMNS.concat(showAi ? [{ key: "ai", label: "AI score", up: false }] : []).forEach(function (column) {
      var cell = make("th", column.key === "missing" ? "wrap" : "");
      cell.setAttribute("scope", "col");
      cell.setAttribute("aria-sort", sortKey === column.key ? (sortUp ? "ascending" : "descending") : "none");
      var button = make("button", "sort", column.label);
      button.type = "button";
      button.addEventListener("click", function () {
        if (sortKey === column.key) sortUp = !sortUp;
        else {
          sortKey = column.key;
          sortUp = column.up;
        }
        renderAccounts();
        var again = byId("sort-" + column.key);
        if (again) again.focus();
      });
      button.id = "sort-" + column.key;
      cell.appendChild(button);
      top.appendChild(cell);
    });
    if (showAi) {
      ["AI reason", "AI opening angle"].forEach(function (label) {
        var cell = make("th", "wrap", label);
        cell.setAttribute("scope", "col");
        top.appendChild(cell);
      });
    }
    head.appendChild(top);

    var body = byId("accounts-rows");
    empty(body);
    var rows = sortedRows();
    rows.slice(0, shown).forEach(function (row) {
      var account = result.accounts[row];
      var name = Report.accountName(table, nameIndex, row);
      var line = make("tr");

      if (tickMode) {
        var tickCell = make("td", "tick");
        var tick = make("input");
        tick.type = "checkbox";
        tick.id = "tick-" + row;
        tick.checked = ticked[row] === true;
        tick.setAttribute("aria-label", "Send " + cut(name, 80) + " to the model");
        tick.addEventListener("change", function () {
          ticked[row] = tick.checked;
          invalidatePreview();
          updatePlanNote();
        });
        tickCell.appendChild(tick);
        line.appendChild(tickCell);
      }

      var first = make("th", "account");
      first.setAttribute("scope", "row");
      first.appendChild(make("span", "account-name", cut(name, 80)));
      var why = make("details", "why");
      why.appendChild(make("summary", "", "Why"));
      var list = make("ul", "why-list");
      account.details.forEach(function (detail) {
        list.appendChild(make("li", "why-" + detail.outcome, detailText(detail)));
      });
      var extra = Report.notes(account);
      if (extra !== "") list.appendChild(make("li", "why-note", extra + "."));
      why.appendChild(list);
      first.appendChild(why);
      // What would lift it to the next tier, from the weights and cut-offs in use.
      var up = make("details", "why");
      up.appendChild(make("summary", "", "Move up a tier"));
      var upList = make("ul", "why-list");
      var next = Rules.nextTier(icp, account);
      next.lines.forEach(function (text, at) {
        upList.appendChild(make("li", at === 0 ? "why-note" : "why-notmet", text));
      });
      if (next.kind === "options" || next.kind === "none") upList.appendChild(make("li", "why-note", Rules.NEXT_NOTE));
      up.appendChild(upList);
      first.appendChild(up);
      line.appendChild(first);

      line.appendChild(make("td", "score", account.score === null ? "No score" : String(account.score)));
      var tierCell = make("td");
      tierCell.appendChild(make("span", tierClass(account.tier), account.tier));
      line.appendChild(tierCell);
      line.appendChild(make("td", "", account.metCount + " of " + account.counted));
      line.appendChild(make("td", "wrap", account.missing.length ? cut(account.missing.join(", "), 160) : "None"));

      if (showAi) {
        var ai = aiResults[row];
        line.appendChild(make("td", "score", ai ? String(ai.score) : ""));
        // Text from a model, or a fixed message. Either way it is placed as plain text.
        line.appendChild(make("td", ai ? "wrap ai-text" : "wrap ai-note", ai ? ai.reason : aiNotes[row] || ""));
        line.appendChild(make("td", "wrap ai-text", ai ? ai.angle : ""));
      }
      body.appendChild(line);
    });

    var more = byId("show-more");
    more.hidden = shown >= rows.length;
    byId("shown-status").textContent = "Showing " + Math.min(shown, rows.length) + " of " + rows.length + ".";
    byId("accounts-note").textContent =
      "Best first. Press a column name to sort by it, \"Why\" under an account for each criterion, and \"Move up a tier\" for what would lift it to the next tier." +
      (showAi ? " The AI columns are advisory and sit next to the rules score, never in place of it." : "");
    byId("ai-stale").hidden = !aiResults.some(Boolean);
  }

  function renderResults() {
    var any = hasScores();
    byId("results-empty").hidden = any;
    byId("results-body").hidden = !any;
    byId("copy-box").hidden = true;
    hideError("link-error");
    if (!any) {
      byId("backtest").hidden = true;
      byId("suggest").hidden = true;
      byId("holdout").hidden = true;
      byId("results-empty").textContent =
        table === null
          ? "Load accounts and add a criterion to see scores. There is nothing to show yet."
          : "Add a criterion, or finish the one you started, to see scores.";
      return;
    }
    byId("headline").textContent = result.counts.A + " of " + result.total;
    var parts = Rules.TIERS.map(function (name) {
      return result.counts[name] + " " + name;
    });
    if (result.counts[Rules.NO_SCORE] > 0) parts.push(result.counts[Rules.NO_SCORE] + " with no score");
    var note = plural(result.total, "account", "accounts") + " scored against " + plural(result.usable, "criterion", "criteria") + ": " + parts.join(", ") + ".";
    if (result.incomplete > 0) note += " " + plural(result.incomplete, "criterion is", "criteria are") + " not finished and not used.";
    if (result.notFound.length > 0) note += " This file has no column for: " + cut(result.notFound.join(", "), 200) + ".";
    byId("results-note").textContent = note;
    renderTiers();
    renderCoverage();
    renderMissing();
    renderBacktest();
    renderSuggestion();
    renderHoldout();
    renderComparison();
    renderAccounts();
  }

  // ---- Copy, download, link, print --------------------------------------

  // Shows text in a read-only box to copy by hand, for when the clipboard is not available.
  function showCopyBox(text, label) {
    byId("copy-box-label").textContent = label;
    var area = byId("copy-text");
    area.value = text;
    byId("copy-box").hidden = false;
    area.focus();
    area.select();
  }

  function copyText(text, doneMessage, boxLabel) {
    function done() {
      setStatus("copy-status", doneMessage);
    }
    function fallback() {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.className = "offscreen";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (error) {}
      document.body.removeChild(area);
      if (ok) done();
      else showCopyBox(text, boxLabel);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  // The download is built in the browser and saved straight to the device,
  // always under one of the three fixed names above.
  function saveFile(text, type, fileName, doneMessage, statusId) {
    try {
      var blob = new Blob([text], { type: type });
      var url = URL.createObjectURL(blob);
      var link = make("a", "offscreen");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      setStatus(statusId, doneMessage);
    } catch (error) {
      setStatus(statusId, "The download did not work in this browser.");
    }
  }

  // The profile travels in the part of the address after the "#", which a
  // browser never sends to a server. The link is only built when someone
  // asks for it, and it is built from the profile alone: Share.encode is
  // given no accounts and no key.
  function icpLink() {
    return location.href.split("#")[0] + "#" + Share.encode(icp);
  }

  // Loads the profile from a shared link, then removes it from the address.
  // A fragment that is not a well formed profile is left alone and ignored.
  function readHash() {
    var loaded = Share.decode(location.hash, Rules.normalizeIcp);
    if (loaded === null) return false;
    try {
      history.replaceState(null, "", location.href.split("#")[0]);
    } catch (error) {
      // Some browsers refuse this for local files. The tool still works.
    }
    useProfile(loaded);
    return true;
  }

  // Replaces the profile with one that has passed every check, from a link
  // or a file. The accounts and the outcome column stay as they are.
  function useProfile(loaded) {
    icp = loaded;
    syncProfileInputs();
    invalidatePreview();
    renderEditor();
    recompute();
  }

  // The profile as a file, built from the profile alone: Profile.toText is
  // given no accounts and no key.
  function saveProfile() {
    saveFile(Profile.toText(icp), "application/json", PROFILE_NAME, "Saved " + PROFILE_NAME + ". It holds the profile only: no accounts and no key.", "profile-file-status");
  }

  // Takes away the message of an earlier load or save, so it is never on
  // screen beside the reason a later file was refused.
  function clearProfileStatus() {
    byId("profile-file-status").textContent = "";
  }

  // Reads a profile file. The text goes through Profile.fromText, which
  // checks every value the way a shared link is checked and refuses the
  // whole file if one is off. A refused file changes nothing.
  function loadProfileText(text) {
    clearProfileStatus();
    var read = Profile.fromText(text, Rules.normalizeIcp);
    if (!read.ok) {
      showError("profile-error", read.message);
      return false;
    }
    hideError("profile-error");
    useProfile(read.icp);
    setStatus("profile-file-status", "Profile loaded from the file." + (table === null ? " Load your accounts to score them." : ""));
    return true;
  }

  // ---- AI reasons -------------------------------------------------------

  // The columns ticked for sending when the user has not chosen: the
  // account name and the columns the profile uses, less the outcome column.
  // Columns are kept by their position in the file, never by their name.
  function defaultAiColumns() {
    if (table === null) return [];
    var picked = [];
    // The outcome column is never ticked here, even when a criterion checks
    // it or it is the name column. It is sent only if the user ticks it.
    if (nameIndex >= 0 && nameIndex !== outcomeIndex) picked.push(nameIndex);
    icp.criteria.forEach(function (criterion) {
      if (Rules.incompleteReason(criterion) !== "") return;
      var position = Rules.matchHeader(table.headers, criterion.column);
      if (position < 0 || position === outcomeIndex) return;
      if (picked.indexOf(position) === -1) picked.push(position);
    });
    return picked;
  }

  function currentAiColumns() {
    return aiColumnsTouched ? aiColumns : defaultAiColumns();
  }

  function renderAiColumns() {
    var box = byId("ai-columns");
    empty(box);
    if (table === null) {
      box.appendChild(make("p", "help", "Load accounts to pick columns."));
      return;
    }
    var picked = currentAiColumns();
    table.headers.forEach(function (header, index) {
      var label = make("label", "check");
      var input = make("input");
      input.type = "checkbox";
      input.id = "col-" + index;
      input.checked = picked.indexOf(index) !== -1;
      label.setAttribute("for", input.id);
      input.addEventListener("change", function () {
        var now = currentAiColumns().filter(function (position) {
          return position !== index;
        });
        if (input.checked) now.push(index);
        aiColumns = now;
        aiColumnsTouched = true;
        invalidatePreview();
      });
      label.appendChild(input);
      label.appendChild(make("span", "", header));
      box.appendChild(label);
    });
  }

  function askedCount() {
    var number = Math.round(Number(byId("ai-count").value));
    if (!isFinite(number) || number < 1) return 0;
    return Math.min(number, Ai.LIMITS.accounts);
  }

  // The rows that would be sent, best first.
  function selectedRows() {
    if (!hasScores()) return [];
    if (byId("ai-select").value === "ticked") {
      return result.order
        .filter(function (row) {
          return ticked[row] === true;
        })
        .slice(0, Ai.LIMITS.accounts);
    }
    return result.order.slice(0, askedCount());
  }

  function updatePlanNote() {
    var count = selectedRows().length;
    byId("ai-plan").textContent = count === 0 ? "No accounts selected, so nothing would be sent." : "This would send " + plural(count, "request", "requests") + ", one for each account.";
  }

  // The words about the profile that go to the model.
  function icpText() {
    var parts = [];
    if (icp.name !== "") parts.push("Profile name: " + icp.name);
    if (icp.description.trim() !== "") parts.push(icp.description.trim());
    var lines = Rules.describeIcp(icp);
    if (lines.length > 0) parts.push("Criteria:\n- " + lines.join("\n- "));
    return parts.join("\n\n");
  }

  // Everything one run would send, worked out before anything is sent.
  function buildPlan() {
    if (!hasScores()) return { ok: false, message: "Load accounts and add a criterion first." };
    var provider = byId("provider").value;
    if (!Object.prototype.hasOwnProperty.call(Ai.PROVIDERS, provider)) return { ok: false, message: "Pick a provider." };
    var model = Ai.cleanModel(byId("model").value);
    if (model === null) return { ok: false, message: "That model id does not look right. Use letters, digits, dots and dashes." };
    var rows = selectedRows();
    if (rows.length === 0)
      return { ok: false, message: byId("ai-select").value === "ticked" ? "No accounts are ticked. Tick some in the table under Results." : "Type how many accounts to send, from 1 to " + Ai.LIMITS.accounts + "." };
    var columns = currentAiColumns();
    var text = icpText();
    var jobs = rows.map(function (row) {
      return { row: row, fields: Ai.accountFields(table.headers, table.rows[row], columns) };
    });
    if (jobs[0].fields.length === 0) return { ok: false, message: "Tick at least one column to send." };
    return { ok: true, provider: provider, model: model, rows: rows, columns: jobs[0].fields.map(function (pair) { return pair[0]; }), icpText: text, jobs: jobs };
  }

  function invalidatePreview() {
    if (active) return;
    previewPlan = null;
    byId("ai-preview-box").hidden = true;
    byId("ai-preview-body").value = "";
  }

  function showPreview() {
    hideError("ai-error");
    var plan = buildPlan();
    if (!plan.ok) {
      invalidatePreview();
      showError("ai-error", plan.message);
      return;
    }
    previewPlan = plan;
    var host = Net.ENDPOINTS[plan.provider].split("/")[2];
    var count = plan.jobs.length;
    byId("ai-preview-count").textContent =
      "This will send " + plural(count, "request", "requests") + " to " + host + ", one for each selected account, a few at a time. Nothing has been sent yet.";
    byId("ai-preview-what").textContent =
      "Each request holds your profile text and these columns: " + cut(plan.columns.join(", "), 300) +
      ". Your key travels only in a request header to " + Ai.PROVIDERS[plan.provider].label + " and is not shown anywhere on this page.";
    byId("ai-preview-body").value = Ai.buildBody(plan.provider, plan.model, plan.icpText, plan.jobs[0].fields);
    byId("ai-send").textContent = "Send " + plural(count, "request", "requests");
    byId("ai-preview-box").hidden = false;
  }

  function setRunning(running) {
    byId("ai-send").disabled = running;
    byId("ai-preview").disabled = running;
    byId("ai-stop").disabled = !running;
  }

  function sendPlan() {
    if (active || previewPlan === null) return;
    var plan = previewPlan;
    hideError("ai-error");
    // Checks the key and the first request before anything is sent.
    var check = Ai.buildRequest(plan.provider, plan.model, apiKey, plan.icpText, plan.jobs[0].fields);
    if (!check.ok) {
      showError("ai-error", check.message);
      return;
    }
    var token = ++runToken;
    var finished = 0;
    var scored = 0;
    var problem = "";
    setRunning(true);
    byId("ai-progress").textContent = "Sending. 0 of " + plan.jobs.length + " done.";
    active = Net.run({
      provider: plan.provider,
      jobs: plan.jobs,
      build: function (job) {
        return Ai.buildRequest(plan.provider, plan.model, apiKey, plan.icpText, job.fields);
      },
      onResult: function (job, outcome) {
        if (token !== runToken) return;
        finished++;
        var note = null;
        if (outcome.kind === "reply") {
          var reply = Ai.readReply(plan.provider, outcome.status, outcome.text);
          if (reply.ok) {
            aiResults[job.row] = reply.result;
            scored++;
          } else {
            note = reply.message;
            if (reply.kind === "auth" || reply.kind === "rate" || reply.kind === "request") problem = reply.message;
          }
        } else note = Ai.outcomeMessage(outcome.kind);
        // A new attempt that failed takes the earlier result for that account
        // away, so an old score is never on screen in place of the failure.
        // An account whose request was never sent in this run, or was dropped
        // when Stop was pressed, was not tried again and keeps what it had.
        var untried = outcome.kind === "notsent" || outcome.kind === "stopped";
        if (note !== null && !untried) aiResults[job.row] = null;
        aiNotes[job.row] = untried && aiResults[job.row] ? null : note;
        byId("ai-progress").textContent = "Sending. " + finished + " of " + plan.jobs.length + " done.";
        if (hasScores()) renderAccounts();
      },
    });
    active.done.then(function (summary) {
      if (token !== runToken) return;
      active = null;
      setRunning(false);
      invalidatePreview();
      var text = "Finished. " + plural(scored, "account has", "accounts have") + " an AI score";
      var unused = plan.jobs.length - scored;
      if (unused > 0) text += ", and " + unused + " could not be used";
      text += ".";
      if (summary.halted === "stopped") text += " You pressed Stop, so the rest were not sent.";
      else if (summary.halted === "auth") text += " The provider did not accept the key, so the rest were not sent.";
      else if (summary.halted === "rate") text += " The provider said to slow down, so the rest were not sent.";
      byId("ai-progress").textContent = text;
      if (problem !== "") showError("ai-error", problem);
      if (hasScores()) renderAccounts();
    });
  }

  function renderProviders() {
    var names = Object.keys(Ai.PROVIDERS);
    fillSelect(
      byId("provider"),
      names.map(function (name) {
        return [name, Ai.PROVIDERS[name].label];
      }),
      names[0]
    );
    setProvider();
  }

  function setProvider() {
    var provider = Ai.PROVIDERS[byId("provider").value];
    byId("model").value = provider.defaultModel;
    var list = byId("model-list");
    empty(list);
    provider.models.forEach(function (name) {
      var option = make("option");
      option.value = name;
      list.appendChild(option);
    });
    byId("key-help").textContent = "Sent only to " + provider.label + ", in a request header. Never stored. " + provider.keyHint + ".";
  }

  function forgetKey() {
    apiKey = "";
    byId("api-key").value = "";
    byId("key-status").textContent = "No key held.";
  }

  // ---- Wiring -----------------------------------------------------------

  function clearAll() {
    resetAi();
    forgetKey();
    table = null;
    nameIndex = -1;
    setOutcomeColumn(-1);
    removeEarlier();
    byId("holdout-share").value = String(Backtest.HOLDOUT.share);
    byId("holdout-seed").value = String(Backtest.HOLDOUT.seed);
    icp = Rules.blankIcp();
    result = null;
    columnNotes = {};
    byId("paste").value = "";
    byId("file").value = "";
    byId("profile-file").value = "";
    hideError("load-error");
    hideError("profile-error");
    syncProfileInputs();
    renderLoad();
    renderEditor();
    recompute();
  }

  function loadExample() {
    if (!loadText(Sample.TEXT, Sample.NAME)) return;
    icp = Rules.normalizeIcp(Sample.ICP);
    syncProfileInputs();
    renderEditor();
    recompute();
    setStatus("load-status", "Example loaded. Every company in it is made up.");
  }

  renderProviders();
  syncProfileInputs();
  renderLoad();
  var opened = readHash();
  if (!opened) {
    renderEditor();
    recompute();
  }
  if (opened) setStatus("profile-status", "Profile loaded from the link. Load your accounts to score them.");

  window.addEventListener("hashchange", function () {
    if (readHash()) setStatus("profile-status", "Profile loaded from the link.");
  });

  byId("file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > Csv.LIMITS.bytes) {
      showError("load-error", "That file is over 5 MB. Export fewer columns or fewer rows, then try again.");
      event.target.value = "";
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      // The text stays in this page. Rules mode cannot send it anywhere.
      if (loadText(String(reader.result), file.name)) setStatus("load-status", "File loaded.");
    };
    reader.onerror = function () {
      showError("load-error", "That file could not be read.");
    };
    reader.readAsText(file);
    event.target.value = "";
  });

  byId("use-paste").addEventListener("click", function () {
    var text = byId("paste").value;
    if (text.trim() === "") {
      showError("load-error", "Paste some CSV text first.");
      return;
    }
    if (loadText(text, "pasted text")) setStatus("load-status", "Pasted text loaded.");
  });

  byId("load-example").addEventListener("click", loadExample);
  byId("clear").addEventListener("click", function () {
    clearAll();
    setStatus("load-status", "Everything cleared, the key included.");
  });

  byId("name-column").addEventListener("change", function () {
    var position = Number(byId("name-column").value);
    if (table !== null && position >= 0 && position < table.headers.length) nameIndex = position;
    changed(false);
  });

  byId("outcome-column").addEventListener("change", function () {
    setOutcomeColumn(Number(byId("outcome-column").value));
    // A column that has just become the outcome column is not sent because of
    // a tick made before it was one. The tick is taken off, and it is sent
    // only if the user ticks it again. A preview made before the change is
    // taken away with it, so Send cannot carry what the preview showed.
    if (aiColumnsTouched && outcomeIndex !== -1) {
      aiColumns = aiColumns.filter(function (position) {
        return position !== outcomeIndex;
      });
      renderAiColumns();
    }
    invalidatePreview();
    renderOutcome();
    recompute();
  });

  byId("add-criterion").addEventListener("click", addCriterion);
  byId("suggest-accept").addEventListener("click", acceptSuggestion);
  byId("holdout-accept").addEventListener("click", acceptHoldout);
  ["holdout-share", "holdout-seed"].forEach(function (id) {
    byId(id).addEventListener("input", function () {
      holdout = runHoldout();
      renderHoldout();
    });
  });

  byId("compare-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    event.target.value = "";
    if (file.size > Csv.LIMITS.bytes) {
      // An oversized file is refused before it is read.
      showError("compare-error", "That file is over 5 MB. It is not a scored CSV this tool could have written from a file it accepts.");
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      // The text stays in this page. It is compared here and sent nowhere.
      loadEarlierText(String(reader.result));
    };
    reader.onerror = function () {
      showError("compare-error", "That file could not be read.");
    };
    reader.readAsText(file);
  });

  byId("compare-key").addEventListener("change", function () {
    var position = Number(byId("compare-key").value);
    matchColumn = table !== null && Math.floor(position) === position && position >= 0 && position < table.headers.length ? position : -1;
    recompute();
  });

  byId("compare-remove").addEventListener("click", function () {
    removeEarlier();
    recompute();
    setStatus("compare-status", "Earlier file removed.");
  });

  byId("compare-save").addEventListener("click", function () {
    if (comparison === null || !comparison.ok || comparison.rows.length === 0) return;
    saveFile("\ufeff" + Csv.serialize(Compare.buildCsvRows(comparison)), "text/csv;charset=utf-8", CHANGES_NAME, "Saved " + CHANGES_NAME + ".", "compare-status");
  });

  byId("save-profile").addEventListener("click", saveProfile);

  byId("profile-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    event.target.value = "";
    if (file.size > Profile.MAX_BYTES) {
      // An oversized file is refused before it is read.
      clearProfileStatus();
      showError("profile-error", Profile.TOO_BIG);
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      loadProfileText(String(reader.result));
    };
    reader.onerror = function () {
      clearProfileStatus();
      showError("profile-error", "That file could not be read.");
    };
    reader.readAsText(file);
  });

  byId("icp-name").addEventListener("input", function () {
    icp.name = byId("icp-name").value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, Rules.LIMITS.name);
    byId("print-name").textContent = icp.name;
    invalidatePreview();
  });

  byId("icp-description").addEventListener("input", function () {
    icp.description = byId("icp-description").value.slice(0, Rules.LIMITS.description);
    invalidatePreview();
  });

  byId("missing").addEventListener("change", function () {
    if (Rules.MISSING.indexOf(byId("missing").value) !== -1) icp.missing = byId("missing").value;
    changed(false);
  });

  byId("must-mode").addEventListener("change", function () {
    if (Rules.MUST_MODES.indexOf(byId("must-mode").value) !== -1) icp.mustMode = byId("must-mode").value;
    byId("cap-field").hidden = icp.mustMode !== "cap";
    changed(false);
  });

  byId("cap").addEventListener("input", function () {
    var text = byId("cap").value.trim();
    if (/^\d{1,3}$/.test(text) && Number(text) <= 100) icp.cap = Number(text);
    changed(false);
  });

  ["tier-a", "tier-b", "tier-c"].forEach(function (id) {
    byId(id).addEventListener("input", function () {
      var tiers = Rules.normalizeTiers({ a: byId("tier-a").value, b: byId("tier-b").value, c: byId("tier-c").value });
      if (tiers === null) {
        showError(
          "tier-error",
          "Cut-offs must be whole numbers from 0 to 100 that go down: A above B above C. Still using A " + icp.tiers.a + ", B " + icp.tiers.b + ", C " + icp.tiers.c + "."
        );
        return;
      }
      hideError("tier-error");
      icp.tiers = tiers;
      changed(false);
    });
  });

  byId("show-more").addEventListener("click", function () {
    shown += PAGE;
    renderAccounts();
  });

  byId("copy-summary").addEventListener("click", function () {
    if (!hasScores()) return;
    copyText(Report.buildSummary(result, context()), "Summary copied.", "Copy this summary by hand");
  });

  byId("copy-link").addEventListener("click", function () {
    var link = icpLink();
    var fragment = link.slice(link.indexOf("#"));
    // A link is only handed over if this page could open it again. A profile
    // with many long values is too long for a link, and one that the reader
    // refuses would open as an empty page.
    if (!Share.fits(fragment)) {
      showError(
        "link-error",
        "This profile is too long for a link: " + fragment.length + " characters, and a link can hold " + Share.MAX_LENGTH +
          ". No link was copied. Use \"Save profile as a file\" in step 2 instead, and send the file."
      );
      return;
    }
    if (Share.decode(fragment, Rules.normalizeIcp) === null) {
      showError("link-error", "This profile could not be packed into a link that opens again. No link was copied. Use \"Save profile as a file\" in step 2 instead.");
      return;
    }
    hideError("link-error");
    copyText(link, "Link copied. It holds the profile only: no accounts and no key.", "Copy this link by hand");
  });

  byId("save-csv").addEventListener("click", function () {
    if (!hasScores()) return;
    var rows = Report.buildCsvRows(result, context());
    saveFile("\ufeff" + Csv.serialize(rows), "text/csv;charset=utf-8", CSV_NAME, "Saved " + CSV_NAME + ".", "copy-status");
  });

  byId("print").addEventListener("click", function () {
    window.print();
  });

  byId("provider").addEventListener("change", function () {
    setProvider();
    invalidatePreview();
  });
  byId("model").addEventListener("input", invalidatePreview);

  byId("api-key").addEventListener("input", function () {
    apiKey = byId("api-key").value;
    byId("key-status").textContent = apiKey === "" ? "No key held." : "A key is held in this page's memory until you reload or press Forget key.";
  });
  byId("forget-key").addEventListener("click", function () {
    forgetKey();
    setStatus("key-status", "Key forgotten.");
    setTimeout(function () {
      if (apiKey === "") byId("key-status").textContent = "No key held.";
    }, 5100);
  });

  byId("ai-select").addEventListener("change", function () {
    byId("ai-count-field").hidden = byId("ai-select").value !== "top";
    invalidatePreview();
    updatePlanNote();
    if (hasScores()) renderAccounts();
  });
  byId("ai-count").addEventListener("input", function () {
    invalidatePreview();
    updatePlanNote();
  });

  byId("ai-preview").addEventListener("click", showPreview);
  byId("ai-send").addEventListener("click", sendPlan);
  byId("ai-stop").addEventListener("click", function () {
    if (active) active.stop();
  });
})();
