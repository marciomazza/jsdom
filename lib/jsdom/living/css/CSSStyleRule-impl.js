"use strict";

const CSSGroupingRuleImpl = require("./CSSGroupingRule-impl.js").implementation;
const CSSStyleProperties = require("../../../generated/idl/CSSStyleProperties.js");
const csstree = require("./helpers/patched-csstree.js");
const cssParser = require("./helpers/css-parser.js");

class CSSStyleRuleImpl extends CSSGroupingRuleImpl {
  #selectorText;
  #style = null;
  // `null` once flushed into `#style`, so a late `_addDeclaration` throws instead of losing data.
  #pendingDeclarations = [];

  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);
    this.#selectorText = privateData.selectorText;
  }

  // Most rules never match an element, so their declarations are only applied once something reads
  // the style.
  get style() {
    if (this.#style === null) {
      this.#style = CSSStyleProperties.createImpl(this._globalObject, [], {
        parentRule: this
      });
      for (const decl of this.#pendingDeclarations) {
        cssParser.applyDeclaration(this.#style, decl);
      }
      this.#pendingDeclarations = null;
    }
    return this.#style;
  }

  // Only called while the parser builds the rule, before anything can read `style`.
  _addDeclaration(decl) {
    if (this.#pendingDeclarations === null) {
      throw new Error("Cannot add a declaration after the rule's style was read");
    }
    this.#pendingDeclarations.push(decl);
  }

  get selectorText() {
    return this.#selectorText;
  }

  set selectorText(value) {
    try {
      const ast = csstree.parse(value, { context: "selectorList" });
      if (ast.children.isEmpty) {
        return;
      }
    } catch {
      return;
    }
    this.#selectorText = value;
    this._selectorSubjects = null;
    this._invalidateStyleCache();
  }

  get type() {
    return 1; // STYLE_RULE
  }

  get cssText() {
    const styleText = this.style.cssText;
    const rules = this.cssRules._list;

    if (rules.length === 0 && !styleText) {
      return `${this.selectorText} { }`;
    }

    if (rules.length === 0) {
      return `${this.selectorText} { ${styleText} }`;
    }

    // Has nested rules: use multi-line format
    let body = "";
    if (styleText) {
      body += `\n  ${styleText}`;
    }
    for (const rule of rules) {
      const ruleText = rule.cssText;
      // Skip empty CSSNestedDeclarations per CSSOM serialization spec
      if (ruleText) {
        body += `\n  ${ruleText}`;
      }
    }
    return `${this.selectorText} {${body}\n}`;
  }
}

exports.implementation = CSSStyleRuleImpl;
