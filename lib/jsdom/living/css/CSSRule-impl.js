"use strict";
const { call, track } = require("./helpers/rules.js");

class CSSRuleImpl {
  constructor(globalObject, args, { id, parentRule = null, parentStyleSheet = null }) {
    this._globalObject = globalObject;
    this._id = id;
    this.parentRule = parentRule;
    this.parentStyleSheet = parentStyleSheet;
    track(this, id);
  }

  _get(field) {
    return call("op_css_get", this._id, field);
  }

  _set(field, value) {
    return call("op_css_set", this._id, field, value);
  }

  get type() {
    return 0;
  }

  get cssText() {
    return this._get("cssText");
  }

  set cssText(_value) {
    // Per spec, setting cssText does nothing
  }
}

exports.implementation = CSSRuleImpl;
