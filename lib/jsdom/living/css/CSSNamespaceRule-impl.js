"use strict";
const CSSRuleImpl = require("./CSSRule-impl.js").implementation;

class CSSNamespaceRuleImpl extends CSSRuleImpl {
  get type() {
    return 10; // NAMESPACE_RULE
  }

  get namespaceURI() {
    return this._get("namespaceURI");
  }

  get prefix() {
    return this._get("prefix");
  }
}

exports.implementation = CSSNamespaceRuleImpl;
