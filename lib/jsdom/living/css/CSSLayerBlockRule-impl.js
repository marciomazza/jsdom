"use strict";
const CSSGroupingRuleImpl = require("./CSSGroupingRule-impl.js").implementation;

class CSSLayerBlockRuleImpl extends CSSGroupingRuleImpl {
  get name() {
    return this._get("name");
  }
}

exports.implementation = CSSLayerBlockRuleImpl;
