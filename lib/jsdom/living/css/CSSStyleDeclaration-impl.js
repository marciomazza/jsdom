"use strict";

const DOMException = require("../../../generated/idl/DOMException.js");
const idlUtils = require("../../../generated/idl/utils.js");
const { computedLonghands, computedValues, declarations } = require("../helpers/dom-tree");
const { asciiLowercase } = require("../helpers/strings");

// A declaration block keeps no declarations of its own: an element's inline style reads and
// writes its `style` attribute, a rule's the block in the native sheet, and the native style
// engine parses and serialises that text.
class CSSStyleDeclarationImpl {
  _computed;
  _readonly = false;
  parentRule;
  #ownerNode;
  #pseudo;

  constructor(globalObject, args, { computed, ownerNode, parentRule, pseudo } = {}) {
    this._globalObject = globalObject;
    this._computed = Boolean(computed);
    this.parentRule = parentRule || null;
    this.#ownerNode = ownerNode || null;
    this.#pseudo = Boolean(pseudo);
  }

  get #text() {
    if (this.parentRule) {
      return this.parentRule._get("style") ?? "";
    }
    return this.#ownerNode.getAttributeNS(null, "style") ?? "";
  }

  // `text` is null when the edit changed nothing.
  #write(text) {
    if (text === null) {
      return;
    }
    if (this.parentRule) {
      this.parentRule._set("style", text);
    } else {
      this.#ownerNode.setAttributeNS(null, "style", text);
    }
  }

  get #base() {
    return (this.#ownerNode?._ownerDocument ?? this._globalObject._document).baseURLSerialized();
  }

  #checkWritable(what) {
    if (this._readonly) {
      throw DOMException.create(this._globalObject, [`${what} can not be modified.`, "NoModificationAllowedError"]);
    }
  }

  #names() {
    if (this._computed) {
      // A pseudo-element's computed style is unimplemented, so it enumerates nothing.
      return this.#pseudo ? [] : computedLonghands(this.#ownerNode);
    }
    return declarations.names(this.#text, this.#base);
  }

  get cssText() {
    return this._computed ? "" : declarations.text(this.#text, this.#base);
  }

  set cssText(text) {
    this.#checkWritable("cssText");
    this.#write(declarations.text(text, this.#base));
  }

  get length() {
    return this.#names().length;
  }

  item(index) {
    return this.#names()[index] ?? "";
  }

  getPropertyPriority(property) {
    if (this._computed) {
      return "";
    }
    return declarations.value(this.#text, this.#base, property)[1] ? "important" : "";
  }

  // For a computed style declaration this is the value the native style engine computes for the
  // owner element.
  getPropertyValue(property) {
    if (this._computed) {
      return computedValues(this.#ownerNode, [property])[0];
    }
    return declarations.value(this.#text, this.#base, property)[0];
  }

  removeProperty(property) {
    this.#checkWritable(`Property ${property}`);
    const text = this.#text;
    const [value] = declarations.value(text, this.#base, property);
    this.#write(declarations.remove(text, this.#base, property));
    return value;
  }

  setProperty(property, value, priority = "") {
    this.#checkWritable(`Property ${property}`);
    if (value === "") {
      this.removeProperty(property);
    } else if (priority === "" || asciiLowercase(priority) === "important") {
      this.#write(declarations.set(this.#text, this.#base, property, value, priority !== ""));
    }
  }

  get [idlUtils.supportedPropertyIndices]() {
    return Array(this.length).keys();
  }

  [idlUtils.supportsPropertyIndex](index) {
    return index >= 0 && index < this.length;
  }
}

exports.implementation = CSSStyleDeclarationImpl;
