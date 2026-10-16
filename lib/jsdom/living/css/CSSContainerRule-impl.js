"use strict";
const CSSConditionRuleImpl = require("./CSSConditionRule-impl.js").implementation;

// The native style engine never produces `@container` rules, so no instance is ever made.
class CSSContainerRuleImpl extends CSSConditionRuleImpl {}

exports.implementation = CSSContainerRuleImpl;
