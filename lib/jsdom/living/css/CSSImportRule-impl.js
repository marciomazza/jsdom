"use strict";
const CSSRuleImpl = require("./CSSRule-impl.js").implementation;
const CSSStyleSheet = require("../../../generated/idl/CSSStyleSheet.js");

class CSSImportRuleImpl extends CSSRuleImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);

    // Its rules are filled in when stylesheets.js fetches the `@import`.
    this.styleSheet = CSSStyleSheet.createImpl(globalObject, [], {
      id: this._id,
      ownerRule: this,
      href: this._get("resolvedHref")
    });
  }

  get href() {
    return this._get("href");
  }

  get layerName() {
    return this._get("layerName");
  }

  get supportsText() {
    return this._get("supportsText");
  }

  // https://drafts.csswg.org/cssom/#dom-cssimportrule-media
  get media() {
    return this.styleSheet.media;
  }

  get type() {
    return 3; // IMPORT_RULE
  }
}

exports.implementation = CSSImportRuleImpl;
