"use strict";
const CSSConditionRuleImpl = require("./CSSConditionRule-impl.js").implementation;

class CSSSupportsRuleImpl extends CSSConditionRuleImpl {
  get type() {
    return 12; // SUPPORTS_RULE
  }

  get matches() {
    return this._get("matches");
  }
}

exports.implementation = CSSSupportsRuleImpl;
