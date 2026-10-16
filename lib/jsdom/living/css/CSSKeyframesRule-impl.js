"use strict";
const CSSRuleImpl = require("./CSSRule-impl.js").implementation;
const CSSRuleList = require("../../../generated/idl/CSSRuleList.js");
const idlUtils = require("../../../generated/idl/utils.js");
const { call } = require("./helpers/rules.js");

class CSSKeyframesRuleImpl extends CSSRuleImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);
    this.cssRules = CSSRuleList.createImpl(globalObject, [], { owner: this, parentRule: this });
  }

  get type() {
    return 7; // KEYFRAMES_RULE
  }

  get name() {
    return this._get("name");
  }

  set name(value) {
    this._set("name", value);
  }

  get length() {
    return this.cssRules.length;
  }

  get [idlUtils.supportedPropertyIndices]() {
    return this.cssRules._list.keys();
  }

  [idlUtils.supportsPropertyIndex](index) {
    return index >= 0 && index < this.cssRules.length;
  }

  [idlUtils.indexedGet](index) {
    return this.cssRules._list[index];
  }

  appendRule(rule) {
    try {
      this.cssRules._insert(rule, this.cssRules.length);
    } catch {
      // Per spec, a keyframe that does not parse is dropped.
    }
  }

  deleteRule(select) {
    const index = call("op_css_find_keyframe", this._id, select);
    if (index !== -1) {
      this.cssRules._remove(index);
    }
  }

  findRule(select) {
    const index = call("op_css_find_keyframe", this._id, select);
    return index === -1 ? null : this.cssRules._list[index];
  }
}

exports.implementation = CSSKeyframesRuleImpl;
