"use strict";
const CSSGroupingRuleImpl = require("./CSSGroupingRule-impl.js").implementation;

class CSSScopeRuleImpl extends CSSGroupingRuleImpl {
  get start() {
    return this._get("start");
  }

  get end() {
    return this._get("end");
  }
}

exports.implementation = CSSScopeRuleImpl;
