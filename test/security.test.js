// Guards the promises in SECURITY.md so a later change cannot quietly break them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const scripts = ["guard.js", "csv.js", "rules.js", "sample.js", "share.js", "profile.js", "backtest.js", "compare.js", "report.js", "ai.js", "net.js", "chart.js", "app.js"];
const html = read("index.html");
const Rules = require("../rules.js");
const Share = require("../share.js");
const Sample = require("../sample.js");
const Ai = require("../ai.js");
const Csv = require("../csv.js");

const POLICY = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
// Not a real key. It only has the shape of one.
const KEY = "sk-test-0000000000000000-not-a-real-key";
const PAGE_URL = "https://shenrydev.github.io/ICP-account-scorer/";

// Every file in the project, apart from what git and the editor keep.
function listFiles(dir, prefix) {
  let found = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    if (entry.name === ".git" || entry.name === "node_modules") return;
    const name = prefix ? prefix + "/" + entry.name : entry.name;
    if (entry.isDirectory()) found = found.concat(listFiles(path.join(dir, entry.name), name));
    else found.push(name);
  });
  return found.sort();
}
const files = listFiles(root, "");
const textFiles = files.filter((name) => !/\.png$/.test(name));

// ---- The content security policy ----

test("the policy is exactly the series policy plus the two provider hosts", () => {
  assert.equal(
    POLICY,
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src https://api.anthropic.com https://api.openai.com; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'"
  );
  assert.equal(html.match(/Content-Security-Policy/g).length, 1);
});

test("the page may connect to exactly two hosts and nothing else", () => {
  const directive = POLICY.split(";").map((part) => part.trim()).find((part) => part.startsWith("connect-src"));
  assert.deepEqual(directive.split(/\s+/).slice(1), ["https://api.anthropic.com", "https://api.openai.com"]);
  assert.equal(POLICY.match(/connect-src/g).length, 1);
});

test("the two hosts are the only web addresses in the policy, with no wildcard, scheme-only or path source", () => {
  assert.deepEqual(POLICY.match(/https?:[^\s;]*/g), ["https://api.anthropic.com", "https://api.openai.com"]);
  assert.doesNotMatch(POLICY, /\*|unsafe-inline|unsafe-eval|unsafe-hashes|data:|blob:|wss?:|'self'\s+https/);
  assert.doesNotMatch(POLICY, /(^|\s)https:(\s|;|$)/);
});

test("everything but connections stays as strict as the rest of the series", () => {
  assert.match(POLICY, /default-src 'none'/);
  assert.match(POLICY, /script-src 'self'(;|$)/);
  assert.match(POLICY, /style-src 'self'(;|$)/);
  assert.match(POLICY, /img-src 'self'(;|$)/);
  assert.match(POLICY, /base-uri 'none'/);
  assert.match(POLICY, /form-action 'none'/);
  assert.match(POLICY, /require-trusted-types-for 'script'/);
  assert.match(POLICY, /trusted-types 'none'/);
  assert.doesNotMatch(POLICY, /frame-src|child-src|font-src|media-src|object-src|worker-src|manifest-src/);
});

test("the hosts the policy allows are the hosts of the two fixed addresses in net.js", () => {
  const Net = require("../net.js");
  const hosts = Object.keys(Net.ENDPOINTS).map((name) => new URL(Net.ENDPOINTS[name]).origin);
  assert.deepEqual(hosts, ["https://api.anthropic.com", "https://api.openai.com"]);
  hosts.forEach((host) => assert.ok(POLICY.includes(host)));
});

test("the policy comes before anything the page loads", () => {
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<link"));
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<script"));
});

test("the page sends no referrer when a link is followed", () => {
  assert.match(html, /<meta name="referrer" content="no-referrer" \/>/);
});

test("everything the page loads is a file in the project, and nothing comes from another site", () => {
  const loaded = [...html.matchAll(/<(?:script|link|img|iframe)[^>]*\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(loaded, ["style.css"].concat(scripts));
  loaded.forEach((name) => {
    assert.ok(files.includes(name), name);
    assert.doesNotMatch(name, /^(https?:)?\/\//);
  });
});

test("the page has no images, frames, forms or embedded objects", () => {
  assert.doesNotMatch(html, /<(img|iframe|object|embed|video|audio|source|base|form)\b/i);
  assert.doesNotMatch(html, /\saction\s*=|\smethod\s*=|<input[^>]*type="(submit|hidden)"/i);
});

test("the page has no inline scripts, handlers, or styles", () => {
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /\sstyle\s*=|<style/i);
});

test("the frame guard runs before every other script", () => {
  const order = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, scripts);
  assert.ok(html.indexOf('<script src="guard.js">') < html.indexOf("<body"));
});

test("the page stays hidden until the frame guard says it is the top page", () => {
  const css = read("style.css");
  assert.match(css, /main \{\s*visibility: hidden;\s*\}/);
  assert.match(css, /\.ready main \{\s*visibility: visible;\s*\}/);
  assert.match(css, /\.framed main \{\s*display: none;\s*\}/);
  assert.match(read("guard.js"), /framed = window\.top !== window\.self/);
});

test("the frame guard hides the page when it is framed and shows it when it is not", () => {
  const run = (top, self) => {
    const document = { documentElement: { className: "" } };
    const window = { self };
    Object.defineProperty(window, "top", { get: top });
    vm.runInNewContext(read("guard.js"), { window, document });
    return document.documentElement.className;
  };
  const self = {};
  assert.equal(run(() => self, self), "ready");
  assert.equal(run(() => ({}), self), "framed");
  assert.equal(run(() => { throw new Error("blocked"); }, self), "framed");
});

// ---- One file may make a request ----

test("net.js is the only file that can make a request", () => {
  for (const name of scripts.filter((item) => item !== "net.js")) {
    assert.doesNotMatch(read(name), /\bfetch\b/i, `${name} mentions the request function`);
  }
  assert.doesNotMatch(html, /\bfetch\b/i);
  const net = read("net.js");
  // Two mentions in code: the stand-in a test may pass, and the browser's own.
  const code = net.replace(/\/\/.*$/gm, "");
  assert.deepEqual(code.match(/\b[\w.]*fetch\b[^;]*/g), ['options.fetch === "function" ? options.fetch : root.fetch.bind(root)']);
});

test("no file uses any other way to reach the network", () => {
  const banned = /XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bimport\s*\(|new Worker|SharedWorker|serviceWorker|RTCPeerConnection|BroadcastChannel|new Image|\.src\s*=|setAttribute\(\s*["']src["']|window\.open|postMessage|navigator\.connection|\.submit\(|require\s*\(/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
  assert.doesNotMatch(html, banned);
});

test("the request goes to an address looked up by a fixed name, never to one that was passed in", () => {
  const net = read("net.js");
  assert.match(net, /var url = ENDPOINTS\[provider\];/);
  assert.match(net, /!own\(ENDPOINTS, provider\)/);
  assert.match(net, /started = send\(url, \{/);
  assert.equal(net.match(/\bsend\(/g).length, 1);
  assert.equal(net.match(/\burl\b/g).length, 2);
  assert.match(net, /var ENDPOINTS = Object\.freeze\(\{\s*anthropic: "https:\/\/api\.anthropic\.com\/v1\/messages",\s*openai: "https:\/\/api\.openai\.com\/v1\/chat\/completions",\s*\}\);/);
});

test("the two provider addresses are the only https addresses in any script", () => {
  const found = [];
  scripts.forEach((name) => (read(name).match(/https:\/\/[^\s"'`)]+/g) || []).forEach((url) => found.push(name + " " + url)));
  assert.deepEqual(found, ["net.js https://api.anthropic.com/v1/messages", "net.js https://api.openai.com/v1/chat/completions"]);
  // The one other address is the fixed name of the SVG format, which is never loaded.
  const plain = [];
  scripts.forEach((name) => (read(name).match(/http:\/\/[^\s"'`)]+/g) || []).forEach((url) => plain.push(name + " " + url)));
  assert.deepEqual(plain, ["chart.js http://www.w3.org/2000/svg"]);
});

test("requests carry no cookies, follow no redirects and send no referrer", () => {
  const net = read("net.js");
  assert.match(net, /credentials: "omit"/);
  assert.match(net, /redirect: "error"/);
  assert.match(net, /referrerPolicy: "no-referrer"/);
  assert.match(net, /cache: "no-store"/);
});

test("net.js never reads a header back, never logs, and drops the text of every error", () => {
  const net = read("net.js");
  assert.doesNotMatch(net, /console|alert\(|\.message|\.stack|String\(error\)|error\.toString/);
  assert.doesNotMatch(net, /request\.headers\[|headers\[["']|x-api-key|authorization/i);
  assert.equal(net.match(/request\.headers/g).length, 2);
});

// ---- The key ----

test("no script stores anything: no storage, cookies, databases or caches", () => {
  const banned = /localStorage|sessionStorage|indexedDB|document\.cookie|cookieStore|openDatabase|caches\.|\bCacheStorage\b|navigator\.storage|window\.name|history\.state|showSaveFilePicker|PasswordCredential|navigator\.credentials/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} stores something`);
  assert.doesNotMatch(html, banned);
});

test("no script writes to the console or shows a dialog", () => {
  for (const name of scripts) assert.doesNotMatch(read(name), /\bconsole\b|\balert\s*\(|\bprompt\s*\(|\bconfirm\s*\(|debugger/, name);
});

test("scripts never build HTML from text or run text as code", () => {
  const banned = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function|createContextualFragment|DOMParser|srcdoc|\.setHTML|createHTML|trustedTypes|execCommand\(\s*["']insertHTML/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
  assert.doesNotMatch(html, banned);
});

test("scripts never run a string on a timer, and never set inline styles", () => {
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /set(Timeout|Interval)\(\s*["'`]/, name);
    assert.doesNotMatch(read(name), /setInterval/, name);
    assert.doesNotMatch(read(name), /\.style\b|cssText|setAttribute\(\s*["']style["']|createElement\(\s*["']style["']\)/, name);
  }
});

test("the key field is a password field that the browser is told not to remember", () => {
  const field = html.match(/<input id="api-key"[^>]*>/)[0];
  assert.match(field, /type="password"/);
  assert.match(field, /autocomplete="off"/);
  assert.match(field, /spellcheck="false"/);
  assert.doesNotMatch(field, /\sname=|\svalue=/);
  assert.equal(html.match(/type="password"/g).length, 1);
});

test("the key lives in one variable, and every use of it is one of a fixed few", () => {
  const app = read("app.js");
  const uses = app.split("\n").filter((line) => /apiKey/.test(line) && !/^\s*\/\//.test(line)).map((line) => line.trim());
  assert.deepEqual(uses, [
    'var apiKey = "";',
    "var check = Ai.buildRequest(plan.provider, plan.model, apiKey, plan.icpText, plan.jobs[0].fields);",
    "return Ai.buildRequest(plan.provider, plan.model, apiKey, plan.icpText, job.fields);",
    'apiKey = "";',
    'apiKey = byId("api-key").value;',
    'byId("key-status").textContent = apiKey === "" ? "No key held." : "A key is held in this page\'s memory until you reload or press Forget key.";',
    'if (apiKey === "") byId("key-status").textContent = "No key held.";',
  ]);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /apiKey/, name);
});

test("the key field is touched in three places: reading it, clearing it and listening to it", () => {
  const app = read("app.js");
  const uses = app.match(/byId\("api-key"\)[^;\n]*/g);
  assert.deepEqual(uses, ['byId("api-key").value = ""', 'byId("api-key").addEventListener("input", function () {', 'byId("api-key").value']);
});

test("the key is handed to the request builder and to nothing else", () => {
  const app = read("app.js");
  const passed = app.match(/[\w.]+\([^()]*\bapiKey\b[^()]*\)/g);
  assert.equal(passed.length, 2);
  passed.forEach((call) => assert.match(call, /^Ai\.buildRequest\(plan\.provider, plan\.model, apiKey, plan\.icpText, /));
  // Nothing takes the key out of the request once it is built.
  assert.doesNotMatch(app, /(check|request|built|reply)\.(headers|body)\b/);
  assert.deepEqual(app.match(/\bcheck\.\w+/g), ["check.ok", "check.message"]);
});

test("in ai.js the key goes into one header for each provider and nowhere else", () => {
  const ai = read("ai.js");
  // Comments and the words inside messages are set aside, so only code is looked at.
  const code = ai.replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  const uses = code.split("\n").filter((line) => /\bkey\b/.test(line)).map((line) => line.trim());
  assert.deepEqual(uses, [
    "function buildHeaders(provider, key) {",
    '"": key,',
    'authorization: "" + key,',
    "function buildRequest(provider, model, key, icpText, fields) {",
    'if (!keyLooksValid(key)) return { ok: false, message: "" };',
    "return { ok: true, provider: provider, headers: buildHeaders(provider, key), body: buildBody(provider, id, icpText, fields) };",
  ]);
  assert.match(ai, /"x-api-key": key,/);
  assert.match(ai, /authorization: "Bearer " \+ key,/);
});

test("the share link is built from the profile alone", () => {
  const app = read("app.js");
  const builder = app.slice(app.indexOf("function icpLink()"), app.indexOf("// Loads the profile from a shared link"));
  assert.match(builder, /return location\.href\.split\("#"\)\[0\] \+ "#" \+ Share\.encode\(icp\);/);
  assert.doesNotMatch(builder, /table|rows|Key|ai/);
  assert.equal(app.match(/Share\.encode\(/g).length, 1);
  assert.equal(app.match(/icpLink\(\)/g).length, 2);
  assert.doesNotMatch(read("share.js").replace(/\/\/.*$/gm, ""), /key|rows|table/i);
});

test("a shared link is read by one function that refuses anything malformed", () => {
  const app = read("app.js");
  assert.match(app, /var loaded = Share\.decode\(location\.hash, Rules\.normalizeIcp\);\s*if \(loaded === null\) return false;/);
  assert.equal(app.match(/location\.hash/g).length, 1);
  assert.doesNotMatch(app, /location\.search|URLSearchParams|decodeURI|unescape|document\.referrer|document\.URL/);
});

test("the profile file is built from the profile alone, and read by one function that refuses anything malformed", () => {
  const app = read("app.js");
  assert.equal(app.match(/Profile\.toText\(/g).length, 1);
  assert.match(app, /saveFile\(Profile\.toText\(icp\), /);
  assert.equal(app.match(/Profile\.fromText\(/g).length, 1);
  assert.match(app, /var read = Profile\.fromText\(text, Rules\.normalizeIcp\);\s*if \(!read\.ok\) \{\s*showError\("profile-error", read\.message\);\s*return false;/);
  // The same checking function a shared link goes through.
  assert.match(app, /Share\.decode\(location\.hash, Rules\.normalizeIcp\)/);
  const code = read("profile.js").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /apiKey|rows|table|accounts/i);
  assert.equal(code.match(/JSON\.parse\(/g).length, 1);
  assert.match(code, /if \(text\.length > MAX_BYTES\) return refuse\(TOO_BIG\);[\s\S]*JSON\.parse\(text\)/);
});

test("a file is only read when the user picks one, in three places, and an oversized one is not read at all", () => {
  const app = read("app.js");
  // The accounts, a profile file, and an earlier scored CSV to compare with.
  assert.equal(app.match(/new FileReader\(\)/g).length, 3);
  assert.equal(app.match(/\.readAsText\(file\)/g).length, 3);
  assert.match(app, /if \(file\.size > Csv\.LIMITS\.bytes\) \{[^}]*showError\("compare-error", [^}]*return;\s*\}\s*var reader = new FileReader\(\);/);
  assert.doesNotMatch(app, /readAsDataURL|readAsArrayBuffer|readAsBinaryString|\.arrayBuffer\(|\.stream\(|webkitRelativePath|showOpenFilePicker|DataTransfer|["']drop["']/);
  assert.match(app, /if \(file\.size > Profile\.MAX_BYTES\) \{[^}]*showError\("profile-error", Profile\.TOO_BIG\);\s*return;\s*\}\s*var reader = new FileReader\(\);/);
  const inputs = [...html.matchAll(/<input[^>]*type="file"[^>]*>/g)].map((m) => m[0]);
  assert.equal(inputs.length, 3);
  inputs.forEach((input) => assert.doesNotMatch(input, /multiple|webkitdirectory|capture|\sname=/));
});

test("the backtest reads the accounts and the scores, and is given no key and no way out", () => {
  const app = read("app.js");
  assert.equal(app.match(/Backtest\.run\(/g).length, 1);
  assert.match(app, /return Backtest\.run\(result, table, outcomeIndex, outcomeList\("won"\), outcomeList\("lost"\), \{ tiers: Rules\.TIERS, noScore: Rules\.NO_SCORE, circular: circular \}\);/);
  assert.doesNotMatch(read("backtest.js"), /apiKey|\bkey\b/i);
});

test("the suggested weights are worked out from the counts and the weights alone, and only the button applies them", () => {
  const app = read("app.js");
  assert.equal(app.match(/Backtest\.suggestWeights\(/g).length, 1);
  const call = app.slice(app.indexOf("function runSuggestion()"), app.indexOf("function recompute()"));
  assert.match(call, /return Backtest\.suggestWeights\(\s*backtest,\s*icp\.criteria\.map\(function \(criterion\) \{\s*return criterion\.weight;\s*\}\),\s*\{ circular: circular \}\s*\);/);
  assert.doesNotMatch(call, /Key|aiResults|Net\.|Ai\./);
  // A weight is set in two places: the weight field as it is typed in, and the accept button.
  assert.deepEqual(app.match(/\.weight\b\s*=[^=][^;]*;/g), [".weight = Number(weight.value);", ".weight = row.suggested;"]);
  assert.doesNotMatch(app, /\["weight"\]|Object\.assign\(/);
  const accept = app.slice(app.indexOf("function acceptSuggestion()"), app.indexOf("function anyAi()"));
  assert.match(accept, /criterion\.weight = row\.suggested;/);
  assert.equal(app.match(/acceptSuggestion/g).length, 2);
  assert.match(app, /byId\("suggest-accept"\)\.addEventListener\("click", acceptSuggestion\);/);
  // The file that does the arithmetic has no way out and nothing random in it.
  const code = read("backtest.js");
  assert.doesNotMatch(code, /apiKey|\bkey\b|Math\.random|\bDate\b/i);
  for (const name of ["net.js", "ai.js"]) assert.doesNotMatch(read(name), /suggestWeights|Backtest/, name);
});

test("the page states the rule, the floor and the warning for suggested weights in fixed words", () => {
  const flat = html.replace(/\s+/g, " ");
  const Backtest = require("../backtest.js");
  assert.match(flat, /worked out in the page with no model/);
  assert.match(flat, new RegExp("It needs at least " + Backtest.SUGGEST_MIN + " accounts with an outcome, with at least " + Backtest.SUGGEST_MIN_SIDE + " won and " + Backtest.SUGGEST_MIN_SIDE + " lost, and nothing changes unless you press the button\\."));
  assert.match(flat, /Suggested weights are fitted to the same accounts the backtest counts, which flatters the backtest\./);
  assert.match(Backtest.SUGGEST_RULE, new RegExp("fewer than " + Backtest.MIN_GROUP + " accounts on either side keeps its weight"));
  for (const text of [flat, Backtest.SUGGEST_RULE]) assert.doesNotMatch(text, /statistically|significant|proven|optimal weights|machine learning/i);
});

test("the holdout check is worked out from the scores, the outcomes and the weights, and only its button applies its weights", () => {
  const app = read("app.js");
  assert.equal(app.match(/Backtest\.holdout\(/g).length, 1);
  const call = app.slice(app.indexOf("function runHoldout()"), app.indexOf("// The accounts on the page beside the earlier scored file"));
  assert.match(call, /share: byId\("holdout-share"\)\.value,\s*seed: byId\("holdout-seed"\)\.value,/);
  assert.match(call, /rescore: function \(weights\) \{\s*return Rules\.scoreAll\(Rules\.withWeights\(icp, weights\), table\);\s*\},/);
  assert.doesNotMatch(call, /Key|aiResults|Net\.|Ai\.|earlier/);
  // The scores for other weights are made from a copy. The profile is written in one place only.
  assert.equal(app.match(/Rules\.withWeights\(/g).length, 1);
  assert.equal(app.match(/function applyWeights\(rows\)/g).length, 1);
  assert.equal(app.match(/applyWeights\(/g).length, 3);
  assert.match(app, /var count = applyWeights\(suggestion\.rows\);/);
  assert.match(app, /var count = applyWeights\(holdout\.rows\);/);
  assert.equal(app.match(/acceptHoldout/g).length, 2);
  assert.match(app, /byId\("holdout-accept"\)\.addEventListener\("click", acceptHoldout\);/);
  assert.match(app, /function acceptHoldout\(\) \{\s*if \(holdout === null \|\| !holdout\.ok \|\| holdout\.changes === 0\) return;/);
  // The share and the seed are read where the check is run and put back on Clear. They go nowhere else.
  assert.equal(app.match(/byId\("holdout-share"\)/g).length, 2);
  assert.equal(app.match(/byId\("holdout-seed"\)/g).length, 2);
  for (const name of ["net.js", "ai.js", "share.js", "profile.js", "report.js"]) assert.doesNotMatch(read(name), /holdout|HOLDOUT|withWeights|nextTier/, name);
});

test("the page states the floors of the holdout check and what it does not show, in fixed words", () => {
  const flat = html.replace(/\s+/g, " ");
  const Backtest = require("../backtest.js");
  assert.match(
    flat,
    new RegExp(
      "It needs at least " + Backtest.SUGGEST_MIN + " accounts with an outcome in the fit part, with at least " + Backtest.SUGGEST_MIN_SIDE + " won and " + Backtest.SUGGEST_MIN_SIDE +
        " lost, and at least " + Backtest.HOLDOUT.minTest + " in the test part, with at least " + Backtest.MIN_GROUP + " won and " + Backtest.MIN_GROUP + " lost\\. Under that it is refused, with the counts\\."
    )
  );
  assert.match(flat, /The split is repeatable: the same file, share and seed always give the same two parts\. It is arithmetic in the page, with no model\./);
  assert.match(flat, /the test part is small, comes from the same file, and changes with the seed\. It is not a check on accounts from anywhere else\./);
  assert.match(flat, new RegExp('<input id="holdout-share" type="number" min="' + Backtest.HOLDOUT.minShare + '" max="' + Backtest.HOLDOUT.maxShare + '" step="1" value="' + Backtest.HOLDOUT.share + '"'));
  assert.match(flat, new RegExp('<input id="holdout-seed" type="number" min="0" max="' + Backtest.HOLDOUT.maxSeed + '" step="1" value="' + Backtest.HOLDOUT.seed + '"'));
  for (const text of [flat, Backtest.HOLDOUT_RULE, Backtest.HOLDOUT_SHOWS, Backtest.HOLDOUT_LIMITS.join(" ")]) assert.doesNotMatch(text, /statistically|significant|proven|optimal weights|machine learning|validated/i);
});

test("what would move an account up a tier is worked out from the profile and that account's own checks, with no model", () => {
  const app = read("app.js");
  assert.equal(app.match(/Rules\.nextTier\(/g).length, 1);
  assert.match(app, /var next = Rules\.nextTier\(icp, account\);/);
  assert.equal(Rules.nextTier.length, 2);
  const rules = read("rules.js");
  const code = rules.slice(rules.indexOf("// ---- What would move an account up a tier"), rules.indexOf("  var api = {"));
  assert.doesNotMatch(code, /Math\.random|\bDate\b|apiKey|\bkey\b/i);
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /using the weights and cut-offs in use\. A failed must-have is in every set, and a disqualifier it matches has to stop matching first\. Rules only, with no model\./);
  assert.match(flat, /It does not say an account can change/);
});

test("an earlier scored CSV goes through the CSV reader and one checking function, and the comparison is given no key and no way out", () => {
  const app = read("app.js");
  assert.equal(app.match(/Compare\.readEarlier\(/g).length, 1);
  assert.match(app, /var read = Compare\.readEarlier\(Csv\.parse\(text, \{ maxColumns: Compare\.MAX_COLUMNS \}\)\);\s*if \(!read\.ok\) \{\s*showError\("compare-error", /);
  assert.equal(app.match(/Compare\.compare\(/g).length, 1);
  assert.match(app, /return Compare\.compare\(\{ table: table, result: result, nameIndex: nameIndex, keyIndex: matchColumn, earlier: earlier, tiers: Rules\.TIERS, noScore: Rules\.NO_SCORE \}\);/);
  assert.equal(app.match(/loadEarlierText\(/g).length, 2);
  const code = read("compare.js");
  assert.doesNotMatch(code, /apiKey|Math\.random|\bDate\b|JSON\.parse/);
  // Values from a file are kept in lists made with no inherited names, under a name that starts with a space.
  assert.equal(code.match(/Object\.create\(null\)/g).length, 3);
  assert.equal(code.match(/var value = " " \+ /g).length, 3);
  assert.deepEqual([...new Set(code.match(/\b\w+\[value\]/g))].sort(), ["before[value]", "earlierSeen[value]", "nowSeen[value]", "seen[value]", "unreadable[value]"]);
  assert.doesNotMatch(code.replace(/Object\.create\(null\)/g, ""), /=\s*\{\s*\}\s*;/);
  for (const name of ["net.js", "ai.js", "share.js", "profile.js", "report.js", "backtest.js", "rules.js"]) assert.doesNotMatch(read(name), /\bCompare\b|IcpScorerCompare/, name);
  // The earlier file is not part of a link, a profile file, the scored CSV, the summary or a request.
  const context = app.slice(app.indexOf("function context()"), app.indexOf("// Counts the win rate by tier"));
  assert.doesNotMatch(context, /earlier|comparison|holdout/);
  const plan = app.slice(app.indexOf("function buildPlan()"), app.indexOf("function invalidatePreview()"));
  assert.doesNotMatch(plan, /earlier|comparison|holdout/);
});

test("the page says the earlier file is read here and kept only in memory, and what the comparison cannot tell", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /The file is read here in the page and is not uploaded\. It is kept in memory until you remove it, press "Clear everything" or reload\./);
  assert.match(flat, /The comparison with an earlier run cannot tell a change in an account's data from a change in the profile\./);
  assert.match(flat, /A value that is blank, or in more than one row, cannot be matched one to one, so those accounts are left out and counted\./);
  const input = html.match(/<input id="compare-file"[^>]*>/)[0];
  assert.match(input, /type="file" accept="\.csv,text\/csv"/);
});

test("the missing data report is built from the scores alone", () => {
  const app = read("app.js");
  assert.equal(app.match(/Rules\.missingReport\(/g).length, 1);
  assert.match(app, /missing = result === null \? null : Rules\.missingReport\(result\);/);
  assert.equal(Rules.missingReport.length, 1);
});

test("the page says what a profile file holds and that the backtest proves nothing", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /A profile file holds the profile only: its name, its description, the criteria and the settings\. It never holds your accounts or a key\./);
  assert.match(flat, /Blanks and other values are left out and counted\. A group with fewer than 5 accounts that have an outcome is marked as too small to read\./);
  assert.match(flat, /It makes no claim that a gap is real or that the profile caused it/);
  assert.match(html, new RegExp("fewer than " + require("../backtest.js").MIN_GROUP + " accounts"));
});

test("typing never changes the address, so nothing typed ends up in browser history", () => {
  const app = read("app.js");
  assert.doesNotMatch(app, /pushState|location\.hash\s*=|location\.href\s*=|location\.assign|location\.replace|location\s*=/);
  assert.equal(app.match(/replaceState/g).length, 1);
  assert.match(app, /replaceState\(null, "", location\.href\.split\("#"\)\[0\]\)/);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /replaceState|pushState|\blocation\b/, name);
  assert.doesNotMatch(html, /href="#/);
});

test("only the page script, the chart and the frame guard touch the page", () => {
  ["csv.js", "rules.js", "sample.js", "share.js", "profile.js", "backtest.js", "compare.js", "report.js", "ai.js"].forEach((name) => {
    assert.doesNotMatch(read(name), /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|\bhistory\b/, name);
  });
  assert.doesNotMatch(read("net.js"), /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|\bhistory\b/);
});

test("text is only ever placed on the page as plain text, by one helper", () => {
  const app = read("app.js");
  assert.match(app, /node\.textContent = text/);
  assert.doesNotMatch(app, /innerText|\.append\(|\.prepend\(|\.before\(|\.after\(|replaceWith|cloneNode|\.html\(/);
});

test("the only attributes a script sets are a fixed, harmless few", () => {
  const allowed = ["for", "scope", "readonly", "aria-label", "aria-sort"];
  const names = [];
  ["app.js", "chart.js"].forEach((name) => {
    [...read(name).matchAll(/setAttribute\(\s*"([^"]+)"/g)].forEach((m) => names.push(m[1]));
  });
  assert.ok(names.length > 0);
  names.forEach((name) => assert.ok(allowed.includes(name), `setAttribute("${name}")`));
  assert.doesNotMatch(read("app.js"), /setAttribute\(\s*[^"]/);
});

test("the only link a script makes is to a file it just built, saved under one of three fixed names", () => {
  const app = read("app.js");
  assert.deepEqual(app.match(/\.href = [^;]+;/g), [".href = url;"]);
  assert.match(app, /var url = URL\.createObjectURL\(blob\);/);
  assert.equal(app.match(/\.download = /g).length, 1);
  assert.match(app, /var CSV_NAME = "icp-account-scorer-results\.csv";/);
  assert.match(app, /var PROFILE_NAME = Profile\.FILE_NAME;/);
  assert.match(read("profile.js"), /var FILE_NAME = "icp-account-scorer-profile\.json";/);
  assert.match(app, /var CHANGES_NAME = Compare\.FILE_NAME;/);
  assert.match(read("compare.js"), /var FILE_NAME = "icp-account-scorer-changes\.csv";/);
  // The helper, and one call for each of the three files. Every name is a constant.
  assert.equal(app.match(/saveFile\(/g).length, 4);
  assert.match(app, /saveFile\("\\ufeff" \+ Csv\.serialize\(Compare\.buildCsvRows\(comparison\)\), "text\/csv;charset=utf-8", CHANGES_NAME, /);
  assert.equal(app.match(/new Blob\(/g).length, 1);
  assert.match(app, /link\.download = fileName;/);
  assert.match(app, /saveFile\("\\ufeff" \+ Csv\.serialize\(rows\), "text\/csv;charset=utf-8", CSV_NAME, /);
  assert.match(app, /saveFile\(Profile\.toText\(icp\), "application\/json", PROFILE_NAME, /);
});

test("the page writes to the clipboard when asked and never reads it", () => {
  for (const name of scripts) assert.doesNotMatch(read(name), /readText|clipboard\.read|["']paste["']\s*,/, name);
  assert.equal(read("app.js").match(/clipboard\.writeText\(/g).length, 1);
});

test("the page itself links to three fixed places, each with rel noopener", () => {
  const links = [...html.matchAll(/<a\s([^>]*)>/g)].map((m) => m[1]);
  assert.deepEqual(
    links.map((attrs) => attrs.match(/href="([^"]+)"/)[1]),
    [PAGE_URL, "https://seankhenry.com/?intent=project#contact", "https://github.com/shenrydev/ICP-account-scorer"]
  );
  links.forEach((attrs) => assert.match(attrs, /rel="noopener"/));
  assert.doesNotMatch(html, /target="_blank"/);
});

// ---- The project ----

test("there are no dependencies to compromise", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.deepEqual(pkg.scripts, { test: "node --test" });
  assert.deepEqual(Object.keys(pkg).sort(), ["description", "license", "name", "private", "scripts", "version"]);
});

test("there is no lock file, no installed package folder and no build output", () => {
  ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "node_modules", "dist", "build", ".env"].forEach((name) => {
    assert.equal(fs.existsSync(path.join(root, name)), false, name);
  });
});

test("the list of files in the project is pinned", () => {
  assert.deepEqual(files, [
    ".gitattributes",
    ".github/ISSUE_TEMPLATE/bug_report.md",
    ".github/ISSUE_TEMPLATE/config.yml",
    ".github/ISSUE_TEMPLATE/feature_request.md",
    ".github/dependabot.yml",
    ".github/workflows/test.yml",
    "CONTRIBUTING.md",
    "LICENSE",
    "README.md",
    "SECURITY.md",
    "ai.js",
    "app.js",
    "backtest.js",
    "chart.js",
    "compare.js",
    "csv.js",
    "guard.js",
    "index.html",
    "net.js",
    "package.json",
    "profile.js",
    "report.js",
    "rules.js",
    "sample-accounts.csv",
    "sample.js",
    "screenshot.png",
    "share.js",
    "style.css",
    "test/ai.test.js",
    "test/backtest.test.js",
    "test/compare.test.js",
    "test/csv.test.js",
    "test/net.test.js",
    "test/page.test.js",
    "test/profile.test.js",
    "test/report.test.js",
    "test/rules.test.js",
    "test/sample.test.js",
    "test/security.test.js",
    "test/share.test.js",
  ]);
});

test("the tests load only Node's own modules and the project's own files", () => {
  files.filter((name) => name.startsWith("test/")).forEach((name) => {
    [...read(name).matchAll(/require\("([^"]+)"\)/g)].forEach((m) => {
      assert.match(m[1], /^(node:(test|assert\/strict|fs|path|vm)|\.\.\/[a-z]+\.js)$/, `${name} requires ${m[1]}`);
    });
  });
});

test("no test calls a real provider: none makes a request of its own", () => {
  // This file is left out only because it holds the pattern itself.
  files.filter((name) => name.startsWith("test/") && name !== "test/security.test.js").forEach((name) => {
    assert.doesNotMatch(read(name), /globalThis\.fetch|\bawait fetch\(|node:https?|node:net|node:dns|node:child_process/, name);
  });
});

test("no file holds anything shaped like a real key", () => {
  for (const name of textFiles) {
    const text = read(name);
    assert.doesNotMatch(text, /sk-ant-[A-Za-z0-9_-]{20,}/, name);
    assert.doesNotMatch(text, /sk-proj-[A-Za-z0-9_-]{20,}/, name);
    (text.match(/sk-[A-Za-z0-9_-]{20,}/g) || []).forEach((found) => assert.match(found, /^sk-test-/, `${name}: ${found.slice(0, 12)}`));
  }
});

test("the test workflow is pinned to a commit, read-only, and runs on Linux and Windows", () => {
  const workflow = read(".github/workflows/test.yml");
  const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.equal(uses.length, 1);
  assert.match(uses[0], /^actions\/checkout@[0-9a-f]{40}$/);
  assert.match(workflow, /permissions:\s*\n\s*contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /os: \[ubuntu-latest, windows-latest\]/);
  assert.match(workflow, /- run: node --test/);
  assert.doesNotMatch(workflow, /secrets\.|API_KEY/);
});

test("no file in the project has a long dash", () => {
  for (const name of textFiles) {
    const text = read(name);
    assert.ok(!text.includes(String.fromCharCode(0x2014)), `${name} has an em dash`);
    assert.ok(!text.includes(String.fromCharCode(0x2013)), `${name} has an en dash`);
  }
});

test("no file name has a character that Windows refuses", () => {
  files.forEach((name) => assert.match(name, /^[A-Za-z0-9._\/-]+$/, name));
});

test("the styles set no fixed width that could push a narrow screen sideways, and load nothing", () => {
  const css = read("style.css");
  assert.doesNotMatch(css, /(^|[\s;{])(min-)?width:\s*\d{3,}px/);
  assert.doesNotMatch(css, /@import|url\(|expression\(|javascript:/i);
});

test("every control on the page has a label, and every button has words on it", () => {
  const ids = [...html.matchAll(/<(?:input|select|textarea)\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, [
    "file", "paste", "name-column", "outcome-column", "icp-name", "missing", "must-mode", "cap", "tier-a", "tier-b", "tier-c", "profile-file", "copy-text",
    "holdout-share", "holdout-seed", "compare-file", "compare-key",
    "provider", "model", "api-key", "icp-description", "ai-select", "ai-count", "ai-preview-body",
  ]);
  ids.forEach((id) => assert.match(html, new RegExp(`<label for="${id}"`), `${id} has no label`));
  const buttons = [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)];
  assert.equal(buttons.length, 18);
  buttons.forEach((m) => {
    assert.ok(m[1].trim().length > 3, m[0]);
    assert.match(m[0], /type="button"/);
  });
});

test("no id is used twice on the page", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test("the page says where requests go, what is sent, and that the AI score is advisory", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /Requests go straight from your browser to the provider you pick\. There is no server of ours in between/);
  assert.match(flat, /the columns you tick below, and your profile text\. Nothing else\./);
  assert.match(flat, /You see the exact first request before anything is sent\./);
  assert.match(flat, /It is never saved, never put in a link or a download, and it is gone when you reload or press "Forget key"\./);
  assert.match(flat, /Create a key just for this, with a low spending limit and only the access it needs, and revoke it when you are done\./);
  assert.match(flat, /text inside your CSV could try to steer it\. The AI score is shown next to the rules score, never in place of it\./);
});

test("the README gives the same advice about keys", () => {
  const readme = read("README.md").replace(/\s+/g, " ");
  assert.match(readme, /restricted/);
  assert.match(readme, /spending limit/);
  assert.match(readme, /revoke/);
});

test("the README states the weight range, the preview button and the file limits as the code has them", () => {
  const readme = read("README.md");
  const app = read("app.js");
  // The weight: the editor and the checker both take 0 up to the limit.
  assert.match(app, /weight\.min = "0";/);
  assert.equal(Rules.normalizeCriterion({ column: "a", op: "notblank", role: "score", weight: 0, min: null, max: null, terms: [] }).weight, 0);
  assert.equal(Rules.normalizeCriterion({ column: "a", op: "notblank", role: "score", weight: Rules.LIMITS.weight + 1, min: null, max: null, terms: [] }), null);
  assert.match(readme, new RegExp("each criterion has a weight from 0 to " + Rules.LIMITS.weight + "\\."));
  assert.doesNotMatch(readme, /weight from 1 to/);
  // Every button the README names in quotes after "press" is a button on the page.
  const label = html.match(/<button type="button" id="ai-preview" class="button">([^<]+)<\/button>/)[1];
  assert.match(readme, new RegExp('press "' + label + '", and then press Send\\.'));
  assert.doesNotMatch(readme, /Preview the first request/);
  // Too many columns is refused, not cut. Too many accounts is cut.
  const wide = Csv.parse(Array.from({ length: Csv.LIMITS.columns + 1 }, (unused, i) => "c" + i).join(",") + "\n" + "1,".repeat(Csv.LIMITS.columns) + "1\n");
  assert.equal(wide.ok, false);
  assert.match(wide.message, /The limit is 60\./);
  const flat = (text) => text.replace(/\s+/g, " ");
  assert.match(flat(readme), /A file over 5 MB, or with more than 60 columns, is refused with a message\. A file with more than 10,000 accounts is cut at 10,000, and the page says so\./);
  assert.match(flat(read("SECURITY.md")), /A file over 5 MB or with more than 60 columns is refused, and a file is cut at 10,000 accounts\./);
  assert.match(flat(html), /A file over 5 MB or with more than 60 columns is refused\. A file with more than 10,000 accounts is cut at 10,000\./);
  for (const text of [readme, read("SECURITY.md"), html]) assert.doesNotMatch(flat(text), /cut at 10,000 accounts and 60 columns|60 columns are refused or cut/);
});

test("the page says the score is the user's own criteria and not a prediction", () => {
  assert.match(html.replace(/\s+/g, " "), /It is not a prediction, and it is only as good as the criteria and the data\./);
  assert.match(html.replace(/\s+/g, " "), /The defaults are examples, not a standard\./);
});

test("the page and the docs carry no prices and no sales pitch beyond the one footer line", () => {
  for (const name of ["index.html", "README.md", "SECURITY.md", "CONTRIBUTING.md"]) {
    // The table of other tools names the Discount Impact Calculator. That one row, word for word, is set aside, and the word stays refused everywhere else.
    const toolRow = "| [Discount Impact Calculator](https://seankhenry.com/tools/discount-impact-calculator) | What a discount does to margin per deal and how many more deals it takes to make the same total margin, with the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/discount-impact-calculator) |";
    assert.doesNotMatch(name === "README.md" ? read(name).replace(toolRow, "") : read(name), /hire me|book a call|pricing|per month|discount|limited time|industry standard|on average|typical(ly)? /i, name);
  }
  assert.equal(html.match(/Talk to Sean Henry/g).length, 1);
});

test("the README lists every other tool in the series, each with its page and its source, and not this one", () => {
  const readme = read("README.md");
  const section = readme.slice(readme.indexOf("## More free GTM tools"), readme.indexOf("## Contributing"));
  const rows = section.split("\n").filter((line) => /^\| \[/.test(line));
  assert.deepEqual(
    rows.map((row) => row.match(/^\| \[[^\]]+\]\((https:\/\/seankhenry\.com\/tools\/[a-z-]+)\) \| [^|]+ \| \[Source\]\((https:\/\/github\.com\/shenrydev\/[A-Za-z-]+)\) \|$/).slice(1)),
    [
      ["https://seankhenry.com/tools/speed-to-lead-calculator", "https://github.com/shenrydev/speed-to-lead-calculator"],
      ["https://seankhenry.com/tools/crm-dedupe-auditor", "https://github.com/shenrydev/crm-dedupe-auditor"],
      ["https://seankhenry.com/tools/rev-share-payout-calculator", "https://github.com/shenrydev/rev-share-payout-calculator"],
      ["https://seankhenry.com/tools/dedupe-cli", "https://github.com/shenrydev/Dedupe-CLI"],
      ["https://seankhenry.com/tools/gtm-agent-skills", "https://github.com/shenrydev/gtm-agent-skills"],
      ["https://seankhenry.com/tools/gtm-mcp-server", "https://github.com/shenrydev/GTMMCPserver"],
      ["https://seankhenry.com/tools/revops-plugin", "https://github.com/shenrydev/RevOpspluginforClaudeCode"],
      ["https://seankhenry.com/tools/awesome-gtm-engineering", "https://github.com/shenrydev/awesome-gtm-engineering"],
      ["https://seankhenry.com/tools/agent-guardrail-starter", "https://github.com/shenrydev/agent-guardrail-starter"],
      ["https://seankhenry.com/tools/gtm-systems-scorecard", "https://github.com/shenrydev/GTM-Systems-Scorecard"],
      ["https://seankhenry.com/tools/reverse-funnel-calculator", "https://github.com/shenrydev/reverse-funnel-calculator"],
      ["https://seankhenry.com/tools/pipeline-coverage-calculator", "https://github.com/shenrydev/pipeline-coverage-calculator"],
      ["https://seankhenry.com/tools/account-research-brief", "https://github.com/shenrydev/account-research-brief"],
      ["https://seankhenry.com/tools/call-transcript-to-crm-notes", "https://github.com/shenrydev/call-transcript-to-crm-notes"],
      ["https://seankhenry.com/tools/sales-capacity-planner", "https://github.com/shenrydev/sales-capacity-planner"],
      ["https://seankhenry.com/tools/cac-payback-ltv-calculator", "https://github.com/shenrydev/cac-payback-ltv-calculator"],
      ["https://seankhenry.com/tools/sales-commission-calculator", "https://github.com/shenrydev/sales-commission-calculator"],
      ["https://seankhenry.com/tools/discount-impact-calculator", "https://github.com/shenrydev/discount-impact-calculator"],
      ["https://seankhenry.com/tools/outbound-math-calculator", "https://github.com/shenrydev/outbound-math-calculator"],
    ]
  );
  assert.doesNotMatch(section, /icp-account-scorer/i);
  assert.match(section, /This is one of a series of open source GTM tools\./);
  assert.doesNotMatch(section, /one of (\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i);
  assert.equal(rows.length, 19);
});
