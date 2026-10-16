"use strict";
const CSSRuleImpl = require("./CSSRule-impl.js").implementation;

// The native style engine never produces `@counter-style` rules, so no instance is ever made.
class CSSCounterStyleRuleImpl extends CSSRuleImpl {}

exports.implementation = CSSCounterStyleRuleImpl;
