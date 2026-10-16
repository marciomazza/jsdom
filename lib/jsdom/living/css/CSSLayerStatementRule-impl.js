"use strict";
const CSSRuleImpl = require("./CSSRule-impl.js").implementation;

class CSSLayerStatementRuleImpl extends CSSRuleImpl {
  get nameList() {
    return Object.freeze(this._get("nameList"));
  }
}

exports.implementation = CSSLayerStatementRuleImpl;
