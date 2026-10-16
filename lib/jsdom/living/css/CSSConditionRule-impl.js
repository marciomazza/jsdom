"use strict";
const CSSGroupingRuleImpl = require("./CSSGroupingRule-impl.js").implementation;

class CSSConditionRuleImpl extends CSSGroupingRuleImpl {
  get conditionText() {
    return this._get("conditionText");
  }
}

exports.implementation = CSSConditionRuleImpl;
