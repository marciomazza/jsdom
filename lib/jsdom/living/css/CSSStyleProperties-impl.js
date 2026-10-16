"use strict";

const CSSStyleDeclarationImpl = require("./CSSStyleDeclaration-impl.js").implementation;
const propertyNames = require("./style-property-names.json");

class CSSStylePropertiesImpl extends CSSStyleDeclarationImpl {}

for (const [attribute, property] of Object.entries(propertyNames)) {
  Object.defineProperty(CSSStylePropertiesImpl.prototype, attribute, {
    get() {
      return this.getPropertyValue(property);
    },
    set(value) {
      this.setProperty(property, value);
    },
    enumerable: true,
    configurable: true
  });
}

exports.implementation = CSSStylePropertiesImpl;
