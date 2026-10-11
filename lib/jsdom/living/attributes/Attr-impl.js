"use strict";

const { setAnExistingAttributeValue } = require("../attributes.js");
const NodeImpl = require("../nodes/Node-impl.js").implementation;
const { ATTRIBUTE_NODE } = require("../node-type.js");
const { wire } = require("../helpers/dom-tree.js");

/* global Deno */
/* eslint-disable camelcase -- the native op names */
const { op_dom_attr_value, op_dom_set_attr } = Deno.core.ops;

exports.implementation = class AttrImpl extends NodeImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);

    this._namespace = privateData.namespace !== undefined ? privateData.namespace : null;
    this._namespacePrefix = privateData.namespacePrefix !== undefined ? privateData.namespacePrefix : null;
    this._localName = privateData.localName;
    this._element = privateData.element !== undefined ? privateData.element : null;
    this._ownValue = privateData.value !== undefined ? privateData.value : "";

    this.nodeType = ATTRIBUTE_NODE;
    this.specified = true;
  }

  get namespaceURI() {
    return this._namespace;
  }

  get prefix() {
    return this._namespacePrefix;
  }

  get localName() {
    return this._localName;
  }

  get name() {
    return this._qualifiedName;
  }

  get nodeName() {
    return this._qualifiedName;
  }

  get value() {
    return this._value;
  }
  set value(value) {
    setAnExistingAttributeValue(this, value);
  }

  // An attached attribute's value lives in the native arena; a detached one keeps its own.
  get _value() {
    const element = this._element;
    if (element === null) {
      return this._ownValue;
    }
    return op_dom_attr_value(element._wire, this._namespace ?? "", this._localName) ?? "";
  }
  set _value(value) {
    const element = this._element;
    if (element === null) {
      this._ownValue = value;
      return;
    }
    const prefix = this._namespacePrefix ?? "";
    op_dom_set_attr(wire(element), this._namespace ?? "", prefix, this._localName, value);
  }

  get ownerElement() {
    return this._element;
  }

  get _qualifiedName() {
    // https://dom.spec.whatwg.org/#concept-attribute-qualified-name
    if (this._namespacePrefix === null) {
      return this._localName;
    }

    return this._namespacePrefix + ":" + this._localName;
  }
};
