"use strict";
/* global Deno */
const DOMException = require("../../../../generated/idl/DOMException.js");

// Sheets and rules live in miniclient's style engine; a JS object holds the id it reaches its
// stylo object by. The ops are looked up per call, as the snapshot is built without them.
exports.call = (name, ...args) => Deno.core.ops[name]?.(...args);

// The registry is made on first use: a snapshot cannot hold one.
let registry;
exports.track = (impl, id) => {
  registry ??= new FinalizationRegistry(held => exports.call("op_css_release", held));
  registry.register(impl, id);
};

exports.throwIfError = (globalObject, name, message) => {
  if (name) {
    throw DOMException.create(globalObject, [message, name]);
  }
};

// Required on use, as these modules require this one.
function interfaces() {
  return {
    CSSStyleRule: require("../../../../generated/idl/CSSStyleRule.js"),
    CSSImportRule: require("../../../../generated/idl/CSSImportRule.js"),
    CSSMediaRule: require("../../../../generated/idl/CSSMediaRule.js"),
    CSSFontFaceRule: require("../../../../generated/idl/CSSFontFaceRule.js"),
    CSSPageRule: require("../../../../generated/idl/CSSPageRule.js"),
    CSSKeyframesRule: require("../../../../generated/idl/CSSKeyframesRule.js"),
    CSSKeyframeRule: require("../../../../generated/idl/CSSKeyframeRule.js"),
    CSSNamespaceRule: require("../../../../generated/idl/CSSNamespaceRule.js"),
    CSSCounterStyleRule: require("../../../../generated/idl/CSSCounterStyleRule.js"),
    CSSSupportsRule: require("../../../../generated/idl/CSSSupportsRule.js"),
    CSSLayerBlockRule: require("../../../../generated/idl/CSSLayerBlockRule.js"),
    CSSLayerStatementRule: require("../../../../generated/idl/CSSLayerStatementRule.js"),
    CSSContainerRule: require("../../../../generated/idl/CSSContainerRule.js"),
    CSSScopeRule: require("../../../../generated/idl/CSSScopeRule.js"),
    CSSNestedDeclarations: require("../../../../generated/idl/CSSNestedDeclarations.js"),
    CSSGroupingRule: require("../../../../generated/idl/CSSGroupingRule.js"),
    CSSRule: require("../../../../generated/idl/CSSRule.js")
  };
}

exports.createRule = (globalObject, [id, name], parentRule, parentStyleSheet) => {
  return interfaces()[name].createImpl(globalObject, [], { id, parentRule, parentStyleSheet });
};
