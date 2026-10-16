"use strict";
const CSSRuleImpl = require("./CSSRule-impl.js").implementation;
const CSSRuleList = require("../../../generated/idl/CSSRuleList.js");

class CSSGroupingRuleImpl extends CSSRuleImpl {
  #cssRules = null;

  get cssRules() {
    this.#cssRules ??= CSSRuleList.createImpl(this._globalObject, [], { owner: this, parentRule: this });
    return this.#cssRules;
  }

  insertRule(rule, index) {
    return this.cssRules._insert(rule, index);
  }

  deleteRule(index) {
    this.cssRules._remove(index);
  }
}

exports.implementation = CSSGroupingRuleImpl;
