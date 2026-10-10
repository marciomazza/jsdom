"use strict";
const documentBench = require("../document-bench");

// A utility-framework stylesheet where few rules match the page, shaped like a real Tailwind v4 +
// daisyUI build: ~1,230 style rules with ~2.6 declarations each, of which a handful match.
// Declaration kinds follow that build's mix (per mille of declarations).

const RULES = 1230;
const MATCHED = 6;

const PLAIN = [
  d => `padding: ${(d % 16) * 0.25}rem`,
  () => "display: flex",
  d => `margin-inline-end: -${d % 12}px`,
  d => `rotate: ${d % 360}deg`,
  () => "box-sizing: border-box",
  d => `font-size: .${(d % 9) + 1}em`
];

const KINDS = [
  [556, d => PLAIN[d % PLAIN.length](d)],
  [142, d => `color: var(--color-c${d % 30})`],
  [124, d => `--tw-u${d}: ${d % 10}`],
  [86, d => `--u${d}-fg: var(--color-c${d % 30})`],
  [38, d => `padding-inline: calc(var(--spacing) * ${d % 12})`],
  [28, d => `border-color: oklch(${d % 100}% 0.1 ${d % 360})`],
  [12, d => `background-color: color-mix(in oklab, var(--color-c${d % 30}) ${d % 100}%, transparent)`],
  [12, d => `border-color: color-mix(in oklab, currentColor ${d % 100}%, #0000)`],
  [2, d => `background-image: linear-gradient(${d % 360}deg, #0000, currentColor)`]
];

function declaration(d) {
  // Spread the kinds over the sheet instead of grouping them.
  let slot = (d * 7919) % 1000;
  for (const [weight, make] of KINDS) {
    if (slot < weight) {
      return make(d);
    }
    slot -= weight;
  }
  throw new Error("KINDS weights must sum to 1000");
}

const rules = [];
let d = 0;
for (let i = 0; i < RULES; i++) {
  const decls = [];
  for (let j = 0; j < (i % 7 < 4 ? 3 : 2); j++) {
    decls.push(declaration(d++));
  }
  rules.push(`.u${i} { ${decls.join("; ")} }`);
}
const sheet = rules.join("\n");
const matchedClasses = Array.from({ length: MATCHED }, (_, k) => `u${Math.floor(k * RULES / MATCHED)}`);

module.exports = () => {
  const { document, bench } = documentBench();
  const window = document.defaultView;

  let style, elements;
  function beforeEach() {
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    style = document.createElement("style");
    style.textContent = sheet;
    elements = matchedClasses.map(className => {
      const div = document.createElement("div");
      div.className = className;
      document.body.appendChild(div);
      return div;
    });
  }

  bench.add("parse sheet", () => {
    document.head.appendChild(style);
  }, { beforeEach });

  bench.add("parse sheet + getComputedStyle (6 matching elements)", () => {
    document.head.appendChild(style);
    for (const el of elements) {
      window.getComputedStyle(el).getPropertyValue("color");
    }
  }, { beforeEach });

  return bench;
};
