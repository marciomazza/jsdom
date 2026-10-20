"use strict";
const { legacyHookDecode } = require("@exodus/bytes/encoding.js");
const CSSStyleSheet = require("../../../../generated/idl/CSSStyleSheet.js");
const { wire } = require("../../helpers/dom-tree");
const { call } = require("./rules.js");

// TODO: this should really implement https://html.spec.whatwg.org/multipage/links.html#link-type-stylesheet
// It (and the things it calls) is nowhere close right now.
exports.fetchStyleSheet = (elementImpl, urlString, importRule) => {
  const document = elementImpl._ownerDocument;
  let defaultEncodingLabel = document._encoding;
  const resourceLoader = document._resourceLoader;

  if (elementImpl.localName === "link" && elementImpl.hasAttributeNS(null, "charset")) {
    defaultEncodingLabel = elementImpl.getAttributeNS(null, "charset");
  }

  // Whether or not the new fetch succeeds, the sheet a previous `href` gave stops applying; a
  // failed one reaches here through `onError`.
  function removeOldSheet() {
    if (!importRule && elementImpl.sheet) {
      exports.removeStyleSheet(elementImpl.sheet, elementImpl);
    }
  }

  function onStyleSheetLoad(data, response) {
    if (!response.ok) {
      throw new Error("Status code: " + response.status);
    }

    // If the element was disconnected before the load could finish, don't process the data.
    if (!elementImpl.isConnected) {
      return;
    }

    const css = legacyHookDecode(data, defaultEncodingLabel);

    // TODO: MIME type checking?
    removeOldSheet();

    if (importRule) {
      call("op_css_import_loaded", elementImpl._wire, urlString, css);
      importRule.styleSheet.cssRules._reset();
      scanForImportRules(importRule.styleSheet, css, elementImpl, [...importRule._chain, urlString]);
      document._clearStyleCache();
    } else {
      const createdSheet = exports.createStyleSheetForElement(css, elementImpl, urlString);
      exports.addStyleSheet(createdSheet, elementImpl);
    }
  }

  elementImpl._sheetRequests ??= [];
  const request = resourceLoader.fetch(urlString, {
    element: elementImpl,
    onLoad: onStyleSheetLoad,
    onError: removeOldSheet
  });
  if (!importRule) {
    // A newer `href` replaces the pending fetches, its old sheet's `@import`s included, which then
    // neither install a sheet nor fire an event, and no longer hold up the resource queue.
    exports.abortStyleSheetFetch(elementImpl);
  }
  elementImpl._sheetRequests.push(request);
};

exports.abortStyleSheetFetch = elementImpl => {
  for (const request of elementImpl._sheetRequests ?? []) {
    request?.abort();
  }
  elementImpl._sheetRequests = [];
};

// https://drafts.csswg.org/cssom/#remove-a-css-style-sheet
exports.removeStyleSheet = (sheet, elementImpl) => {
  const { styleSheets } = elementImpl._ownerDocument;
  styleSheets._remove(sheet);

  // Remove the association explicitly; in the spec it's implicit so this step doesn't exist.
  elementImpl.sheet = null;
  call("op_css_sheet_detach", sheet._id);

  elementImpl._ownerDocument._clearStyleCache();

  sheet.ownerNode = null;
  sheet.ownerRule = null;
};

// https://drafts.csswg.org/cssom/#create-a-css-style-sheet, except that the native style engine
// parses the text and drops what does not parse.
exports.createStyleSheetForElement = (cssText, elementImpl, href) => {
  const document = elementImpl._ownerDocument;
  const baseURLString = href ?? document.baseURLSerialized();
  const media = elementImpl.getAttributeNS(null, "media") || "";
  const id = call("op_css_sheet_new", wire(document), wire(elementImpl), cssText, baseURLString, media);
  const sheetImpl = CSSStyleSheet.createImpl(elementImpl._globalObject, [], {
    id,
    href,
    ownerNode: elementImpl,
    title: elementImpl.getAttributeNS(null, "title")
  });
  scanForImportRules(sheetImpl, cssText, elementImpl, [baseURLString]);
  return sheetImpl;
};

// https://drafts.csswg.org/cssom/#add-a-css-style-sheet
exports.addStyleSheet = (sheet, elementImpl) => {
  elementImpl._ownerDocument.styleSheets._add(sheet);

  // Set the association explicitly; in the spec it's implicit.
  elementImpl.sheet = sheet;

  elementImpl._ownerDocument._clearStyleCache();

  // TODO: title and disabled stuff
};

// Fetches the `@import`s of `sheetImpl`, whose text is `cssText`, for `elementImpl`'s sheet;
// `chain` holds the URLs of the sheets above, so a sheet importing itself is not fetched again.
// Tracking in https://github.com/jsdom/jsdom/issues/2124
function scanForImportRules(sheetImpl, cssText, elementImpl, chain) {
  // Reading the rules builds a JS object per rule, so only text that can hold an `@import` is read:
  // a literal one, or an at-keyword spelled with CSS escapes (the `@` itself cannot be escaped).
  if (!/@(import|[\w-]*\\)/i.test(cssText)) {
    return;
  }
  for (const ruleImpl of sheetImpl.cssRules._list) {
    if (ruleImpl.type !== 3) {
      continue;
    }
    const url = ruleImpl.styleSheet.href;
    if (url === null) {
      // All resource loading errors in jsdom must have `cause`s.
      const error = new Error(`Could not parse CSS @import URL "${ruleImpl.href}"`, {
        cause: new TypeError("Invalid URL")
      });
      error.type = "resource-loading";
      error.url = ruleImpl.href;
      elementImpl._globalObject._settings.virtualConsole.emit("jsdomError", error);
    } else if (!chain.includes(url)) {
      ruleImpl._chain = chain;
      exports.fetchStyleSheet(elementImpl, url, ruleImpl);
    }
  }
}
