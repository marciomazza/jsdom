"use strict";

const CSSStyleProperties = require("../../../../generated/idl/CSSStyleProperties.js");

// Its values come from miniclient's native style engine, read on each access, so nothing is
// cascaded or cached here.
function getComputedStyleDeclaration(elementImpl, { pseudo = false } = {}) {
  const declaration = CSSStyleProperties.createImpl(elementImpl._globalObject, [], {
    computed: true,
    ownerNode: elementImpl,
    pseudo
  });
  declaration._readonly = true;
  return declaration;
}

exports.SHADOW_DOM_PSEUDO_REGEXP = /^::(?:part|slotted)\(/i;
exports.getComputedStyleDeclaration = getComputedStyleDeclaration;
