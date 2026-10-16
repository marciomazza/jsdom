"use strict";
const CSSGroupingRuleImpl = require("./CSSGroupingRule-impl.js").implementation;

// The native style engine never produces `@page` rules, so no instance is ever made.
class CSSPageRuleImpl extends CSSGroupingRuleImpl {}

exports.implementation = CSSPageRuleImpl;
