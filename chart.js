// Draws how many accounts are in each tier as bars, in plain SVG. No
// library. Each bar's length is a number set as an SVG attribute, and its
// tier and count are written beside it as text. Colors come from classes in
// style.css.
(function (root) {
  "use strict";

  var SVG = "http://www.w3.org/2000/svg";

  function el(name, attrs) {
    var node = document.createElementNS(SVG, name);
    Object.keys(attrs || {}).forEach(function (key) {
      node.setAttribute(key, attrs[key]);
    });
    return node;
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // A whole number from 0 to 100, whatever was passed in.
  function clamp(percent) {
    var value = Math.round(Number(percent));
    return isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  }

  // `bars` is a list of { name, count }. `total` is the number of accounts.
  function draw(container, bars, total) {
    while (container.firstChild) container.removeChild(container.firstChild);
    var words = [];
    bars.forEach(function (bar) {
      var share = total > 0 ? clamp((100 * bar.count) / total) : 0;
      var row = make("div", "bar-row");
      row.appendChild(make("span", "bar-name", bar.name));
      var svg = el("svg", { class: "bar", viewBox: "0 0 100 10", preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" });
      svg.appendChild(el("rect", { class: "bar-track", x: 0, y: 0, width: 100, height: 10 }));
      if (share > 0) svg.appendChild(el("rect", { class: "bar-fill", x: 0, y: 0, width: share, height: 10 }));
      row.appendChild(svg);
      row.appendChild(make("span", "bar-value", bar.count + " (" + share + "%)"));
      container.appendChild(row);
      words.push(bar.name + ": " + bar.count + ", " + share + "%");
    });
    container.setAttribute("aria-label", "Bar chart of accounts in each tier. " + words.join(". ") + ". The table below has the same figures.");
  }

  var api = { draw: draw };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.IcpScorerChart = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
