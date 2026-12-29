// Writes a profile (the ICP definition) as the text of a JSON file, and
// reads one back. Pure text in, pure data out: no DOM and no network.
//
// A profile file holds what a shared link holds and nothing else: the name,
// the description, the two settings, the cap, the cut-offs and the
// criteria. It never holds an account, and it never holds an API secret.
// This file is given neither.
//
// The text is:
//   { "format": "icp-account-scorer-profile", "version": 1, "profile": {
//       "name", "description", "missing", "mustMode", "cap",
//       "tiers": { "a", "b", "c" },
//       "criteria": [{ "column", "op", "role", "weight", "min", "max", "terms" }] } }
// A file is read whole or not at all. Anything that is not exactly that
// shape, with every value passing the same checks a shared link gets, is
// refused with a fixed message.
(function (root) {
  "use strict";

  var FORMAT = "icp-account-scorer-profile";
  var VERSION = 1;
  var FILE_NAME = "icp-account-scorer-profile.json";
  // Text longer than this is not even parsed. The largest profile the page
  // can build is well under it.
  var MAX_BYTES = 512 * 1024;

  var TOO_BIG = "That file is over 512 KB, which is more than any profile this tool saves. It was not loaded.";
  var NOT_PROFILE = "That file is not a profile saved by this tool. It was not loaded.";
  var NEWER = "That profile was saved in a newer format than this page reads. It was not loaded.";
  var BAD_VALUE = "That profile file holds a value this tool does not accept, so none of it was loaded.";

  var TOP_NAMES = ["format", "profile", "version"];
  var PROFILE_NAMES = ["cap", "criteria", "description", "missing", "mustMode", "name", "tiers"];
  var TIER_NAMES = ["a", "b", "c"];
  var CRITERION_NAMES = ["column", "max", "min", "op", "role", "terms", "weight"];

  function isPlain(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  // True when the object has exactly these names of its own, and no others.
  function hasExactly(value, names) {
    if (!isPlain(value)) return false;
    var found = Object.keys(value).sort();
    if (found.length !== names.length) return false;
    for (var i = 0; i < names.length; i++) if (found[i] !== names[i]) return false;
    return true;
  }

  // `icp` is a profile in the shape rules.js uses. Only the named parts of
  // it are copied, so nothing else it may carry can reach the file.
  function toText(icp) {
    var packed = {
      format: FORMAT,
      version: VERSION,
      profile: {
        name: icp.name,
        description: icp.description,
        missing: icp.missing,
        mustMode: icp.mustMode,
        cap: icp.cap,
        tiers: { a: icp.tiers.a, b: icp.tiers.b, c: icp.tiers.c },
        criteria: icp.criteria.map(function (criterion) {
          return {
            column: criterion.column,
            op: criterion.op,
            role: criterion.role,
            weight: criterion.weight,
            min: criterion.min,
            max: criterion.max,
            terms: criterion.terms.slice(),
          };
        }),
      },
    };
    return JSON.stringify(packed, null, 2) + "\n";
  }

  function refuse(message) {
    return { ok: false, message: message };
  }

  // Returns { ok: true, icp } with a clean profile, or { ok: false, message }.
  // `normalize` is normalizeIcp from rules.js, the same check a shared link
  // goes through. It refuses the whole profile if one value is off.
  function fromText(text, normalize) {
    if (typeof text !== "string" || typeof normalize !== "function") return refuse(NOT_PROFILE);
    if (text.length > MAX_BYTES) return refuse(TOO_BIG);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var packed;
    try {
      packed = JSON.parse(text);
    } catch (error) {
      return refuse(NOT_PROFILE);
    }
    if (!isPlain(packed) || packed.format !== FORMAT) return refuse(NOT_PROFILE);
    if (typeof packed.version === "number" && packed.version > VERSION) return refuse(NEWER);
    if (packed.version !== VERSION || !hasExactly(packed, TOP_NAMES)) return refuse(NOT_PROFILE);
    var profile = packed.profile;
    if (!hasExactly(profile, PROFILE_NAMES)) return refuse(BAD_VALUE);
    var tiers = profile.tiers;
    if (!hasExactly(tiers, TIER_NAMES) || !Array.isArray(profile.criteria)) return refuse(BAD_VALUE);
    // A file stores numbers as numbers. Text where a number belongs is refused.
    if (typeof tiers.a !== "number" || typeof tiers.b !== "number" || typeof tiers.c !== "number") return refuse(BAD_VALUE);
    var criteria = [];
    for (var i = 0; i < profile.criteria.length; i++) {
      var item = profile.criteria[i];
      if (!hasExactly(item, CRITERION_NAMES)) return refuse(BAD_VALUE);
      if (item.min !== null && typeof item.min !== "number") return refuse(BAD_VALUE);
      if (item.max !== null && typeof item.max !== "number") return refuse(BAD_VALUE);
      criteria.push({ column: item.column, op: item.op, role: item.role, weight: item.weight, min: item.min, max: item.max, terms: item.terms });
    }
    var icp = normalize({
      name: profile.name,
      description: profile.description,
      missing: profile.missing,
      mustMode: profile.mustMode,
      cap: profile.cap,
      tiers: { a: tiers.a, b: tiers.b, c: tiers.c },
      criteria: criteria,
    });
    return icp === null ? refuse(BAD_VALUE) : { ok: true, icp: icp };
  }

  var api = { FORMAT: FORMAT, VERSION: VERSION, FILE_NAME: FILE_NAME, MAX_BYTES: MAX_BYTES, TOO_BIG: TOO_BIG, toText: toText, fromText: fromText };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerProfile = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
