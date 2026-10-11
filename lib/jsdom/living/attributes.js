"use strict";
const DOMException = require("../../generated/idl/DOMException");

const { HTML_NS } = require("./helpers/namespaces");
const { asciiLowercase } = require("./helpers/strings");
const { queueAttributeMutationRecord } = require("./helpers/mutation-observers");
const { enqueueCECallbackReaction } = require("./helpers/custom-elements");

/* global Deno */
/* eslint-disable camelcase -- the native op names */
const { op_dom_attrs, op_dom_remove_attr } = Deno.core.ops;

// The native arena holds attribute values and order. `_attrNodes` maps each attached attribute's
// namespace and local name to its `Attr`, so the arena order maps onto existing identities.
// jsdom normalizes the empty namespace to null, so "" cannot collide with a real one.
const attrKey = (namespace, localName) => (namespace ?? "") + "\0" + localName;

exports.attributeList = function (element) {
  if (element._attrNodes === null) {
    return [];
  }
  return op_dom_attrs(element._wire).map(a => element._attrNodes.get(attrKey(a.ns, a.local)));
};

exports.attributesByName = function (element) {
  const names = new Map();
  for (const attribute of element._attributeList) {
    const entry = names.get(attribute._qualifiedName);
    if (entry === undefined) {
      names.set(attribute._qualifiedName, [attribute]);
    } else {
      entry.push(attribute);
    }
  }
  return names;
};

function invalidate(element) {
  element._attrView = null;
  element._attrNames = null;
}

function attach(element, attribute) {
  const value = attribute._value;
  attribute._element = element;
  attribute._ownerDocument = element._ownerDocument;
  attribute._ownValue = undefined;
  attribute._value = value;
  (element._attrNodes ??= new Map()).set(attrKey(attribute._namespace, attribute._localName), attribute);
  invalidate(element);
}

// A detached `Attr` keeps the value it had, outside the arena.
function detach(element, attribute) {
  const value = attribute._value;
  element._attrNodes.delete(attrKey(attribute._namespace, attribute._localName));
  attribute._element = null;
  attribute._ownValue = value;
  invalidate(element);
}

function isAttached(element, attribute) {
  return element._attrNodes?.get(attrKey(attribute._namespace, attribute._localName)) === attribute;
}

// The following three are for https://dom.spec.whatwg.org/#concept-element-attribute-has. We don't just have a
// predicate tester since removing that kind of flexibility gives us the potential for better future optimizations.

/* eslint-disable no-restricted-properties */

exports.hasAttribute = function (element, A) {
  return element._attributeList.includes(A);
};

exports.hasAttributeByName = function (element, name) {
  return element._attributesByNameMap.has(name);
};

exports.hasAttributeByNameNS = function (element, namespace, localName) {
  return element._attributeList.some(attribute => {
    return attribute._localName === localName && attribute._namespace === namespace;
  });
};

// https://dom.spec.whatwg.org/#handle-attribute-changes
function handleAttributeChanges(element, attribute, oldValue, value) {
  const { _localName, _namespace } = attribute;
  queueAttributeMutationRecord(element, _localName, _namespace, oldValue);

  if (element._ceState === "custom") {
    enqueueCECallbackReaction(element, "attributeChangedCallback", [
      _localName,
      oldValue,
      value,
      _namespace
    ]);
  }

  element._attributeChangeSteps(_localName, oldValue, value, _namespace);
}

// https://dom.spec.whatwg.org/#concept-element-attributes-change
exports.changeAttribute = (element, attribute, value) => {
  const oldValue = attribute._value;
  attribute._value = value;
  handleAttributeChanges(element, attribute, oldValue, value);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-append
exports.appendAttribute = function (element, attribute) {
  attach(element, attribute);
  handleAttributeChanges(element, attribute, null, attribute._value);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-remove
exports.removeAttribute = function (element, attribute) {
  if (!isAttached(element, attribute)) {
    return;
  }
  const value = attribute._value;
  op_dom_remove_attr(element._wire, attribute._namespace ?? "", attribute._localName);
  detach(element, attribute);
  handleAttributeChanges(element, attribute, value, null);
};

// https://dom.spec.whatwg.org/#concept-element-attributes-replace
// Both share namespace and local name, so the arena swaps the new one in at the same position.
exports.replaceAttribute = function (element, oldAttr, newAttr) {
  if (!isAttached(element, oldAttr)) {
    return;
  }
  const oldValue = oldAttr._value;
  detach(element, oldAttr);
  attach(element, newAttr);
  handleAttributeChanges(element, oldAttr, oldValue, newAttr._value);
};

exports.getAttributeByName = function (element, name) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-get-by-name

  if (element._namespaceURI === HTML_NS &&
      element._ownerDocument._parsingMode === "html") {
    name = asciiLowercase(name);
  }

  const cache = element._attributesByNameMap;
  const entry = cache.get(name);
  if (!entry) {
    return null;
  }

  return entry[0];
};

exports.getAttributeByNameNS = function (element, namespace, localName) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-get-by-namespace

  if (namespace === "") {
    namespace = null;
  }

  const attributeList = element._attributeList;
  for (let i = 0; i < attributeList.length; ++i) {
    const attr = attributeList[i];
    if (attr._namespace === namespace && attr._localName === localName) {
      return attr;
    }
  }

  return null;
};

// Both of the following functions implement https://dom.spec.whatwg.org/#concept-element-attributes-get-value.
// Separated them into two to keep symmetry with other functions.
exports.getAttributeValue = function (element, localName) {
  const attr = exports.getAttributeByNameNS(element, null, localName);

  if (!attr) {
    return "";
  }

  return attr._value;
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

exports.setAttributeValue = function (element, localName, value, prefix, namespace) {
  // https://dom.spec.whatwg.org/#concept-element-attributes-set-value

  if (prefix === undefined) {
    prefix = null;
  }
  if (namespace === undefined) {
    namespace = null;
  }

  const attribute = exports.getAttributeByNameNS(element, namespace, localName);
  if (attribute === null) {
    const newAttribute = element._ownerDocument._createAttribute({
      namespace,
      namespacePrefix: prefix,
      localName,
      value
    });
    exports.appendAttribute(element, newAttribute);

    return;
  }

  exports.changeAttribute(element, attribute, value);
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

  return element._attributeList.map(a => a._qualifiedName);
};

exports.hasAttributes = function (element) {
  // Needed by https://dom.spec.whatwg.org/#dom-element-hasattributes

  return element._attributeList.length > 0;
};
