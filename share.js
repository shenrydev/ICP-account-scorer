// Packs a profile (the ICP definition) into the part of a link after the
// "#", and reads it back. Browsers never send that part of an address to a
// server. Pure text in, pure data out: no DOM and no network.
//
// A link holds the profile and nothing else: the criteria, the weights, the
// cut-offs, the two settings, the name and the description. It never holds
// account data, and it never holds an API key. This file is not given either.
//
// The format is "icp=" followed by base64url text. Decoded, it is a JSON
// list in a fixed order:
//   [1, name, description, missing, mustMode, cap, [a, b, c], [criterion...]]
// and each criterion is
//   [column, op, role, weight, min, max, [terms...]]
// Anything that is not exactly that is ignored whole.
(function (root) {
  "use strict";

  var PREFIX = "icp=";
  var VERSION = 1;
  // A fragment longer than this is not even looked at.
  var MAX_LENGTH = 12000;

  function toBase64Url(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // Returns the text, or null when the input is not base64url of valid UTF-8.
  function fromBase64Url(text) {
    if (!/^[A-Za-z0-9_-]+$/.test(text) || text.length % 4 === 1) return null;
    try {
      var binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (error) {
      return null;
    }
  }

  // `icp` is a profile in the shape rules.js uses.
  function encode(icp) {
    var packed = [
      VERSION,
      icp.name,
      icp.description,
      icp.missing,
      icp.mustMode,
      icp.cap,
      [icp.tiers.a, icp.tiers.b, icp.tiers.c],
      icp.criteria.map(function (criterion) {
        return [criterion.column, criterion.op, criterion.role, criterion.weight, criterion.min, criterion.max, criterion.terms.slice()];
      }),
    ];
    return PREFIX + toBase64Url(JSON.stringify(packed));
  }

  // Returns a clean profile, or null when the text is not a well formed
  // one. A leading "#" is allowed. `normalize` is normalizeIcp from
  // rules.js, which checks every value and refuses the whole profile if one
  // is off. The lists are read by position, so no name from the link is
  // ever used as a key.
  function decode(fragment, normalize) {
    if (typeof fragment !== "string" || typeof normalize !== "function") return null;
    if (fragment.length > MAX_LENGTH) return null;
    var text = fragment.charAt(0) === "#" ? fragment.slice(1) : fragment;
    if (text.slice(0, PREFIX.length) !== PREFIX) return null;
    var json = fromBase64Url(text.slice(PREFIX.length));
    if (json === null) return null;
    var packed;
    try {
      packed = JSON.parse(json);
    } catch (error) {
      return null;
    }
    if (!Array.isArray(packed) || packed.length !== 8 || packed[0] !== VERSION) return null;
    var tiers = packed[6];
    var list = packed[7];
    if (!Array.isArray(tiers) || tiers.length !== 3 || !Array.isArray(list)) return null;
    var criteria = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!Array.isArray(item) || item.length !== 7) return null;
      criteria.push({ column: item[0], op: item[1], role: item[2], weight: item[3], min: item[4], max: item[5], terms: item[6] });
    }
    // A link stores numbers as numbers. Text where a number belongs is refused.
    for (var c = 0; c < criteria.length; c++) {
      if (criteria[c].min !== null && typeof criteria[c].min !== "number") return null;
      if (criteria[c].max !== null && typeof criteria[c].max !== "number") return null;
    }
    if (typeof tiers[0] !== "number" || typeof tiers[1] !== "number" || typeof tiers[2] !== "number") return null;
    return normalize({
      name: packed[1],
      description: packed[2],
      missing: packed[3],
      mustMode: packed[4],
      cap: packed[5],
      tiers: { a: tiers[0], b: tiers[1], c: tiers[2] },
      criteria: criteria,
    });
  }

  // Whether a fragment made by encode, with its leading "#", is short enough
  // for decode to look at. A profile with many long values can be legal and
  // still too long for a link, and a link that is too long opens as nothing.
  function fits(fragment) {
    return typeof fragment === "string" && fragment.length <= MAX_LENGTH;
  }

  var api = { PREFIX: PREFIX, VERSION: VERSION, MAX_LENGTH: MAX_LENGTH, encode: encode, decode: decode, fits: fits };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerShare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
