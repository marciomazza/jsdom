"use strict";
const whatwgURL = require("whatwg-url");
const StyleSheetImpl = require("./StyleSheet-impl.js").implementation;
const CSSRuleList = require("../../../generated/idl/CSSRuleList.js");
const DOMException = require("../../../generated/idl/DOMException.js");
const { wrapperForImpl } = require("../../../generated/idl/utils.js");
const { call, track } = require("./helpers/rules.js");

class CSSStyleSheetImpl extends StyleSheetImpl {
  #constructed;
  #disallowModification = false;
  #cssRules = null;

  // `privateData.id` names a `<style>` or `<link>` sheet, or an `@import`'s, whose rule owns the id.
  constructor(globalObject, args, privateData = {}) {
    super(globalObject, args, privateData);
    this.ownerRule = privateData.ownerRule || null;
    this.#constructed = !("id" in privateData);
    if (!this.#constructed) {
      this._id = privateData.id;
      if (!this.ownerRule) {
        track(this, this._id);
      }
      return;
    }

    // https://drafts.csswg.org/cssom/#dom-cssstylesheet-cssstylesheet
    const { baseURL, media, disabled } = args[0];
    const document = globalObject._document;
    this._constructorDocument = document;
    let base = document.baseURLSerialized();
    if (baseURL) {
      const parsed = whatwgURL.parseURL(baseURL, { baseURL: whatwgURL.parseURL(base) });
      if (parsed === null) {
        throw DOMException.create(globalObject, ["The base URL is not valid.", "NotAllowedError"]);
      }
      base = whatwgURL.serializeURL(parsed);
    }
    const mediaText = typeof media === "string" ? media : media.mediaText;
    this._id = call("op_css_sheet_new", document._wire, -1, "", base, mediaText);
    track(this, this._id);
    if (disabled) {
      this.disabled = true;
    }
  }

  get parentStyleSheet() {
    return this.ownerRule?.parentStyleSheet ?? null;
  }

  _canAdopt(document) {
    return this.#constructed && this._constructorDocument === document;
  }

  get cssRules() {
    this.#cssRules ??= CSSRuleList.createImpl(this._globalObject, [], { owner: this });
    return this.#cssRules;
  }

  // Legacy alias for cssRules
  get rules() {
    return this.cssRules;
  }

  insertRule(rule, index) {
    // TODO: check origin-clean flag
    this.#checkModificationAllowed();
    return this.cssRules._insert(rule, index);
  }

  deleteRule(index) {
    // TODO: check origin-clean flag
    this.#checkModificationAllowed();
    this.cssRules._remove(index);
  }

  // Legacy method
  addRule(selector, style, index = this.cssRules.length) {
    this.insertRule(`${selector} { ${style} }`, index);
    return -1;
  }

  // Legacy method
  removeRule(index) {
    this.deleteRule(index);
  }

  replaceSync(text) {
    this.#checkReplaceAllowed("replaceSync");
    this.#replace(text);
  }

  replace(text) {
    try {
      this.#checkReplaceAllowed("replace");
    } catch (error) {
      return Promise.reject(error);
    }
    this.#disallowModification = true;

    // Deferred via a microtask so the disallow modification flag is observable between the call
    // and the promise settling.
    return new Promise(resolve => {
      queueMicrotask(() => {
        this.#replace(text);
        this.#disallowModification = false;

        // webidl2js doesn't auto-wrap return values: https://github.com/jsdom/webidl2js/issues/257
        resolve(wrapperForImpl(this));
      });
    });
  }

  #replace(text) {
    call("op_css_sheet_replace", this._id, text);
    this.cssRules._reset();
  }

  #checkReplaceAllowed(method) {
    if (!this.#constructed) {
      throw DOMException.create(this._globalObject, [
        `Cannot call ${method} on non-constructed CSSStyleSheet.`,
        "NotAllowedError"
      ]);
    }
    this.#checkModificationAllowed();
  }

  #checkModificationAllowed() {
    if (this.#disallowModification) {
      throw DOMException.create(this._globalObject, [
        "The stylesheet is currently being modified.",
        "NotAllowedError"
      ]);
    }
  }
}

exports.implementation = CSSStyleSheetImpl;
