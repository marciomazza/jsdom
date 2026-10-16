"use strict";
const CSSGroupingRuleImpl = require("./CSSGroupingRule-impl.js").implementation;
const CSSStyleProperties = require("../../../generated/idl/CSSStyleProperties.js");

class CSSStyleRuleImpl extends CSSGroupingRuleImpl {
  #style = null;

  get style() {
    this.#style ??= CSSStyleProperties.createImpl(this._globalObject, [], { parentRule: this });
    return this.#style;
  }

  get selectorText() {
    return this._get("selectorText");
  }

  set selectorText(value) {
    this._set("selectorText", value);
  }

  get type() {
    return 1; // STYLE_RULE
  }
}

exports.implementation = CSSStyleRuleImpl;
