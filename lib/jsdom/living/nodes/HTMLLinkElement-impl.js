"use strict";
const DOMTokenList = require("../../../generated/idl/DOMTokenList");
const HTMLElementImpl = require("./HTMLElement-impl").implementation;
const idlUtils = require("../../../generated/idl/utils");
const { fetchStyleSheet, removeStyleSheet, abortStyleSheetFetch } = require("../css/helpers/stylesheets");
const whatwgURL = require("whatwg-url");

// Important reading: "appropriate times to obtain the resource" in
// https://html.spec.whatwg.org/multipage/semantics.html#link-type-stylesheet

class HTMLLinkElementImpl extends HTMLElementImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);

    this.sheet = null;
  }

  get relList() {
    if (this._relList === undefined) {
      this._relList = DOMTokenList.createImpl(this._globalObject, [], {
        element: this,
        attributeLocalName: "rel",
        supportedTokens: new Set(["stylesheet"])
      });
    }
    return this._relList;
  }

  _insertionSteps() {
    maybeFetchAndProcess(this);
  }

  _removingSteps(isSubtreeRoot, oldAncestor) {
    super._removingSteps(isSubtreeRoot, oldAncestor);

    abortStyleSheetFetch(this);
    if (this.sheet) {
      removeStyleSheet(this.sheet, this);
    }
  }

  _attributeChangeSteps(localName, oldValue, value, namespace) {
    super._attributeChangeSteps(localName, oldValue, value, namespace);

    if (namespace === null && localName === "href") { // TODO crossorigin="" or type=""
      // An emptied, invalid or removed `href` fetches nothing, but still ends the pending fetch
      // and drops the sheet; any other replaces the sheet once it loads.
      abortStyleSheetFetch(this);
      if (this.sheet && linkedURL(this) === null) {
        removeStyleSheet(this.sheet, this);
      }
      maybeFetchAndProcess(this);
    }

    // https://html.spec.whatwg.org/multipage/semantics.html#attr-link-disabled
    if (namespace === null && localName === "disabled") {
      if (value === null) {
        maybeFetchAndProcess(this);
      } else {
        abortStyleSheetFetch(this);
        if (this.sheet) {
          removeStyleSheet(this.sheet, this);
        }
      }
    }

    if (namespace === null && localName === "rel") {
      if (this._relList !== undefined) {
        this._relList.attrModified();
      }
      // Becoming a stylesheet link fetches, as with `rel` set by a preload's `onload`; ceasing to
      // be one drops its sheet.
      const was = isStylesheetRel(oldValue);
      if (!was && isStylesheetRel(value)) {
        maybeFetchAndProcess(this);
      } else if (was && !isStylesheetRel(value) && this.sheet) {
        removeStyleSheet(this.sheet, this);
      }
    }
  }

  get _accept() {
    return "text/css,*/*;q=0.1";
  }
}

module.exports = {
  implementation: HTMLLinkElementImpl
};

// https://html.spec.whatwg.org/multipage/links.html#link-type-stylesheet
function maybeFetchAndProcess(el) {
  if (!isExternalResourceLink(el)) {
    return;
  }

  // A disabled link is not fetched; removing `disabled` fetches it.
  if (el.hasAttributeNS(null, "disabled")) {
    return;
  }

  // Browsing-context connected
  if (!el.isConnected || !el._ownerDocument._defaultView) {
    return;
  }

  fetchAndProcess(el);
}

// https://html.spec.whatwg.org/multipage/semantics.html#default-fetch-and-process-the-linked-resource
// TODO: refactor into general link-fetching like the spec.
function fetchAndProcess(el) {
  const url = linkedURL(el);
  if (url === null) {
    return;
  }

  // TODO handle crossorigin="", nonce, integrity="", referrerpolicy=""

  const serialized = whatwgURL.serializeURL(url);

  fetchStyleSheet(el, serialized);
}

function linkedURL(el) {
  const href = el.getAttributeNS(null, "href");
  if (href === null || href === "") {
    return null;
  }
  return el._ownerDocument.encodingParseAURL(href);
}

function isExternalResourceLink(el) {
  // for our purposes, only stylesheets can be external resource links
  const wrapper = idlUtils.wrapperForImpl(el);
  return isStylesheetRel(wrapper.rel) && el.hasAttributeNS(null, "href");
}

// rel is a space-separated list of tokens, and the original rel types are case-insensitive.
function isStylesheetRel(rel) {
  return /(?:[ \t\n\r\f]|^)stylesheet(?:[ \t\n\r\f]|$)/i.test(rel ?? "");
}
