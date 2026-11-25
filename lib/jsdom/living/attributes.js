"use strict";
const DOMException = require("../../generated/idl/DOMException");

const { HTML_NS } = require("./helpers/namespaces");
const { asciiLowercase } = require("./helpers/strings");
const { queueAttributeMutationRecord } = require("./helpers/mutation-observers");
const { enqueueCECallbackReaction } = require("./helpers/custom-elements");

const { wire } = require("./helpers/dom-tree");

/* global Deno */
/* eslint-disable camelcase -- the native op names */
const { op_dom_attr, op_dom_attr_by_name, op_dom_attrs, op_dom_remove_attr, op_dom_set_attr } = Deno.core.ops;

// The native arena holds every attribute's name, value and position. An `Attr` is only created
// when its identity is asked for, then kept in `_attrNodes` under its namespace and local name.
// jsdom normalizes the empty namespace to null, so "" cannot collide with a real one.
function attrKey(namespace, localName) {
  return (namespace ?? "") + "\0" + localName;
}

// An arena record ({ ns, prefix, local, value }) or null.
function record(element, namespace, localName) {
  return element._wire < 0 ? null : op_dom_attr(element._wire, namespace ?? "", localName);
}

function recordByName(element, name) {
  if (element._wire < 0) {
    return null;
  }
  if (element._namespaceURI === HTML_NS && element._ownerDocument._parsingMode === "html") {
    name = asciiLowercase(name);
  }
  return op_dom_attr_by_name(element._wire, name);
}

function attrFor(element, { ns, prefix, local }) {
  const key = attrKey(ns, local);
  let attribute = element._attrNodes?.get(key);
  if (attribute === undefined) {
    attribute = element._ownerDocument._createAttribute({ namespace: ns, namespacePrefix: prefix, localName: local });
    attribute._element = element;
    attribute._ownValue = undefined;
    (element._attrNodes ??= new Map()).set(key, attribute);
  }
  return attribute;
}

exports.attributeList = function (element) {
  return element._wire < 0 ? [] : op_dom_attrs(element._wire).map(r => attrFor(element, r));
};

function attach(element, attribute) {
  const value = attribute._value;
  attribute._element = element;
  attribute._ownerDocument = element._ownerDocument;
  attribute._ownValue = undefined;
  attribute._value = value;
  (element._attrNodes ??= new Map()).set(attrKey(attribute._namespace, attribute._localName), attribute);
  element._attrView = null;
}

// A detached `Attr` keeps the value it had, outside the arena.
function detach(element, attribute) {
  const value = attribute._value;
  element._attrNodes.delete(attrKey(attribute._namespace, attribute._localName));
  attribute._element = null;
  attribute._ownValue = value;
  element._attrView = null;
}

// https://dom.spec.whatwg.org/#concept-element-attribute-has
/* eslint-disable no-restricted-properties */

exports.hasAttribute = function (element, A) {
  return A._element === element;
};

exports.hasAttributeByName = function (element, name) {
  return recordByName(element, name) !== null;
};

exports.hasAttributeByNameNS = function (element, namespace, localName) {
  return record(element, namespace, localName) !== null;
};

// https://dom.spec.whatwg.org/#handle-attribute-changes
function handleAttributeChanges(element, localName, namespace, oldValue, value) {
  queueAttributeMutationRecord(element, localName, namespace, oldValue);

  if (element._ceState === "custom") {
    enqueueCECallbackReaction(element, "attributeChangedCallback", [
      localName,
      oldValue,
      value,
      namespace
    ]);
  }

  element._attributeChangeSteps(localName, oldValue, value, namespace);
}
exports.handleAttributeChanges = handleAttributeChanges;

// Sets an attribute's value without creating its `Attr`. `existing` is its arena record, or null
// to append a new attribute; a changed attribute keeps its prefix.
function writeAttribute(element, existing, namespace, prefix, localName, value) {
  const attribute = element._attrNodes?.get(attrKey(namespace, localName));
  if (attribute !== undefined) {
    exports.changeAttribute(element, attribute, value);
    return;
  }
  const kept = existing === null ? prefix : existing.prefix;
  op_dom_set_attr(wire(element), namespace ?? "", kept ?? "", localName, value);
  if (existing === null) {
    element._attrView = null;
  }
  handleAttributeChanges(element, localName, namespace, existing === null ? null : existing.value, value);
}

// https://dom.spec.whatwg.org/#concept-element-attributes-change
exports.changeAttribute = (element, attribute, value) => {
  const oldValue = attribute._value;
  attribute._value = value;
  handleAttributeChanges(element, attribute._localName, attribute._namespace, oldValue, value);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-append
exports.appendAttribute = function (element, attribute) {
  attach(element, attribute);
  handleAttributeChanges(element, attribute._localName, attribute._namespace, null, attribute._value);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-remove
exports.removeAttribute = function (element, attribute) {
  if (attribute._element !== element) {
    return;
  }
  const value = attribute._value;
  op_dom_remove_attr(element._wire, attribute._namespace ?? "", attribute._localName);
  detach(element, attribute);
  handleAttributeChanges(element, attribute._localName, attribute._namespace, value, null);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-replace
// Both share namespace and local name, so the arena swaps the new one in at the same position.
exports.replaceAttribute = function (element, oldAttr, newAttr) {
  if (oldAttr._element !== element) {
    return;
  }
  const oldValue = oldAttr._value;
  detach(element, oldAttr);
  attach(element, newAttr);
  handleAttributeChanges(element, oldAttr._localName, oldAttr._namespace, oldValue, newAttr._value);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-get-by-name
exports.getAttributeByName = function (element, name) {
  const found = recordByName(element, name);
  return found === null ? null : attrFor(element, found);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-get-by-namespace
exports.getAttributeByNameNS = function (element, namespace, localName) {
  const found = record(element, namespace === "" ? null : namespace, localName);
  return found === null ? null : attrFor(element, found);
};

// The value of the attribute that getAttributeByName() would return, or null.
exports.getAttributeValueByName = function (element, name) {
  return recordByName(element, name)?.value ?? null;
};

// The value of the attribute that getAttributeByNameNS() would return, or null.
exports.getAttributeValueByNameNS = function (element, namespace, localName) {
  return record(element, namespace === "" ? null : namespace, localName)?.value ?? null;
};

// https://dom.spec.whatwg.org/#concept-element-attributes-get-value
exports.getAttributeValue = function (element, localName) {
  return record(element, null, localName)?.value ?? "";
};

exports.getAttributeValueNS = function (element, namespace, localName) {
  const attr = exports.getAttributeByNameNS(element, namespace, localName);

  if (!attr) {
    return "";
  }

  return attr._value;
};

exports.setAttribute = function (element, attr) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-set

  if (attr._element !== null && attr._element !== element) {
    throw DOMException.create(element._globalObject, ["The attribute is in use.", "InUseAttributeError"]);
  }

  const oldAttr = exports.getAttributeByNameNS(element, attr._namespace, attr._localName);
  if (oldAttr === attr) {
    return attr;
  }

  if (oldAttr !== null) {
    exports.replaceAttribute(element, oldAttr, attr);
  } else {
    exports.appendAttribute(element, attr);
  }

  return oldAttr;
};

// https://dom.spec.whatwg.org/#concept-element-attributes-set-value
exports.setAttributeValue = function (element, localName, value, prefix = null, namespace = null) {
  writeAttribute(element, record(element, namespace, localName), namespace, prefix, localName, value);
};

// Element's setAttribute() and toggleAttribute(): an existing attribute is found by its qualified
// name, a new one gets it as its local name. `name` is already lowercased where that applies.
exports.setAttributeValueByName = function (element, name, value) {
  const found = recordByName(element, name);
  if (found === null) {
    writeAttribute(element, null, null, null, name, value);
  } else {
    writeAttribute(element, found, found.ns, found.prefix, found.local, value);
  }
};

// https://dom.spec.whatwg.org/#set-an-existing-attribute-value
exports.setAnExistingAttributeValue = (attribute, value) => {
  const element = attribute._element;
  if (element === null) {
    attribute._value = value;
  } else {
    exports.changeAttribute(element, attribute, value);
  }
};

exports.removeAttributeByName = function (element, name) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-remove-by-name

  const attr = exports.getAttributeByName(element, name);

  if (attr !== null) {
    exports.removeAttribute(element, attr);
  }

  return attr;
};

exports.removeAttributeByNameNS = function (element, namespace, localName) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-remove-by-namespace

  const attr = exports.getAttributeByNameNS(element, namespace, localName);

  if (attr !== null) {
    exports.removeAttribute(element, attr);
  }

  return attr;
};

exports.attributeNames = function (element) {
  // Needed by https://dom.spec.whatwg.org/#dom-element-getattributenames
  if (element._wire < 0) {
    return [];
  }
  return op_dom_attrs(element._wire).map(r => {
    return r.prefix === null ? r.local : r.prefix + ":" + r.local;
  });
};

exports.hasAttributes = function (element) {
  // Needed by https://dom.spec.whatwg.org/#dom-element-hasattributes
  return element._wire >= 0 && op_dom_attrs(element._wire).length > 0;
};
