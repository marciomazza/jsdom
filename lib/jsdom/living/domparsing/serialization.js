"use strict";

const produceXMLSerialization = require("w3c-xmlserializer");
const DOMException = require("../../../generated/idl/DOMException");
const utils = require("../../../generated/idl/utils");
const { wire } = require("../helpers/dom-tree");
const NODE_TYPE = require("../node-type");

/* global Deno */
/* eslint-disable camelcase -- the native op name */
const { op_dom_serialize } = Deno.core.ops;

module.exports.fragmentSerialization = (node, { outer, requireWellFormed, globalObject }) => {
  const contextDocument =
    node.nodeType === NODE_TYPE.DOCUMENT_NODE ? node : node._ownerDocument;
  if (contextDocument._parsingMode === "html") {
    // The native arena serializes like parse5 does through jsdom's tree adapter.
    return op_dom_serialize(wire(node), Boolean(outer), contextDocument._parseOptions.scriptingEnabled !== false);
  }

  const childNodes = outer ? [node] : node._childrenToArray();

  try {
    let serialized = "";
    for (let i = 0; i < childNodes.length; ++i) {
      serialized += produceXMLSerialization(
        utils.wrapperForImpl(childNodes[i]),
        { requireWellFormed }
      );
    }
    return serialized;
  } catch (e) {
    throw DOMException.create(globalObject, [e.message, "InvalidStateError"]);
  }
};
