"use strict";
const CSSRuleImpl = require("./CSSRule-impl.js").implementation;
const CSSStyleProperties = require("../../../generated/idl/CSSStyleProperties.js");
const { throwIfError } = require("./helpers/rules.js");

class CSSKeyframeRuleImpl extends CSSRuleImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);
    this.style = CSSStyleProperties.createImpl(globalObject, [], { parentRule: this });
  }

  get type() {
    return 8; // KEYFRAME_RULE
  }

  get keyText() {
    return this._get("keyText");
  }

  set keyText(value) {
    const result = this._set("keyText", value);
    throwIfError(this._globalObject, typeof result === "string" && result, "Invalid keyframe selector.");
  }
}

exports.implementation = CSSKeyframeRuleImpl;
