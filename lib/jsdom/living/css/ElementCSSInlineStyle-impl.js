"use strict";
const CSSStyleProperties = require("../../../generated/idl/CSSStyleProperties.js");

class ElementCSSInlineStyle {
  _initElementCSSInlineStyle() {
    this._style = null;
  }

  // Built on first access: few elements ever read `style`, and each declaration object costs a
  // wrapper and a proxy at element creation.
  get style() {
    return (this._style ??= CSSStyleProperties.createImpl(this._globalObject, [], {
      ownerNode: this
    }));
  }
}

module.exports = {
  implementation: ElementCSSInlineStyle
};
