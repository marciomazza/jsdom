"use strict";

const { createElement } = require("../../living/helpers/create-element");
const { HTML_NS } = require("../../living/helpers/namespaces");
const { impl, link, materialize, wire } = require("../../living/helpers/dom-tree");
const { updateRadioButtonGroupsForTreeChange } = require("../../living/helpers/form-controls");
const {
  customElementReactionsStack, invokeCEReactions, lookupCEDefinition
} = require("../../living/helpers/custom-elements");

const DocumentType = require("../../../generated/idl/DocumentType");
const DocumentFragment = require("../../../generated/idl/DocumentFragment");
const Text = require("../../../generated/idl/Text");
const Comment = require("../../../generated/idl/Comment");

const { handleAttributeChanges, setAttributeValue } = require("../../living/attributes");
const nodeTypes = require("../../living/node-type");

/* global Deno */
/* eslint-disable camelcase -- the native op names */
const {
  op_dom_attr_value, op_dom_attrs, op_dom_parse_document, op_dom_parse_fragment, op_dom_parse_step,
  op_dom_tree_records
} = Deno.core.ops;

// A `<form>` among the context's inclusive ancestors keeps a nested `<form>` tag from opening
// one, as parse5 checks it: by qualified name, in any namespace.
function formAncestor(contextElement) {
  for (let node = contextElement; node; node = node.parentNode) {
    if (node._qualifiedName === "form") {
      return node;
    }
  }
  return null;
}

// `synchronous` runs a defined custom element's constructor right away, as the document parser
// does.
function createNode(record, ownerDocument, synchronous = false) {
  const { _globalObject } = ownerDocument;
  switch (record.type) {
    case nodeTypes.ELEMENT_NODE: {
      const isValue = op_dom_attr_value(record.id, "", "is") ?? null;
      const element = createElement(ownerDocument, record.name, record.ns, null, isValue, synchronous);
      if ("_parserInserted" in element) {
        element._parserInserted = true;
      }
      return element;
    }
    case nodeTypes.TEXT_NODE:
      return Text.createImpl(_globalObject, [], { ownerDocument });
    case nodeTypes.COMMENT_NODE:
      return Comment.createImpl(_globalObject, [], { ownerDocument });
    default:
      throw new Error(`Unexpected node type ${record.type} in a parsed fragment`);
  }
}

// Impls for the arena fragment `w` and its subtree, template contents included, created in tree
// order as parse5 would; `created` collects them.
function materializeFragment(w, ownerDocument, host, created) {
  const { _globalObject } = ownerDocument;
  const fragment = materialize(DocumentFragment.createImpl(_globalObject, [], { ownerDocument, host }), w);
  for (const record of op_dom_tree_records(w)) {
    const node = materialize(createNode(record, ownerDocument), record.id);
    link(impl(record.parent), node);
    created.push(node);
    if (record.contents !== null) {
      const contentsDocument = node._templateContents._ownerDocument;
      node._templateContents = materializeFragment(record.contents, contentsDocument, node, created);
    }
  }
  return fragment;
}

// What appending each attribute the parser already wrote to the arena would have run.
function runAttributeSteps(element) {
  for (const { ns, local, value } of op_dom_attrs(element._wire)) {
    handleAttributeChanges(element, local, ns, null, value);
  }
}

// What the parse5 adapter's attribute writes and appends change on brand-new nodes of a
// detached fragment; nothing is connected or observed yet.
function runParserSteps(nodes) {
  for (const node of nodes) {
    if (node.nodeType === nodeTypes.ELEMENT_NODE) {
      runAttributeSteps(node);
    }
    const parent = node.parentNode;
    parent._invalidateCaches();
    updateRadioButtonGroupsForTreeChange(node, parent);
    node._insertionSteps?.();
    parent._childrenInsertedSteps();
  }
}

// html5ever parses straight into the native arena; the impls are then created from it.
function parseFragment(markup, contextElement) {
  const ownerDocument = contextElement.localName === "template" && contextElement.namespaceURI === HTML_NS ?
    contextElement.content._ownerDocument :
    contextElement._ownerDocument;
  const scripting = ownerDocument._parseOptions.scriptingEnabled !== false;
  const form = formAncestor(contextElement);
  const w = op_dom_parse_fragment(markup, wire(contextElement), form ? wire(form) : -1, scripting);
  const created = [];
  const fragment = materializeFragment(w, ownerDocument, null, created);
  runParserSteps(created);
  return fragment;
}

// Creates a node's impl the way the document parser does: a defined custom element is
// constructed synchronously, in its own reactions scope, with no markup insertion meanwhile.
function createParsedNode(record, doctype, document) {
  if (doctype) {
    const { name } = record;
    const { public_id: publicId, system_id: systemId } = doctype;
    const ownerDocument = document;
    const node = DocumentType.createImpl(document._globalObject, [], { name, publicId, systemId, ownerDocument });
    return materialize(node, record.id);
  }
  if (record.type !== nodeTypes.ELEMENT_NODE) {
    return materialize(createNode(record, document), record.id);
  }
  const synchronous = lookupCEDefinition(document, record.ns, record.name) !== null;
  if (synchronous) {
    document._throwOnDynamicMarkupInsertionCounter++;
    customElementReactionsStack.push([]);
  }
  const element = materialize(createNode(record, document, synchronous), record.id);
  runAttributeSteps(element);
  if (synchronous) {
    invokeCEReactions(customElementReactionsStack.pop());
    document._throwOnDynamicMarkupInsertionCounter--;
  }
  return element;
}

// Inserts what one parser step added through `_insert`, node by node in tree order and each still
// childless, as a tree builder inserts. An element's end-of-element steps (a script running, a
// style sheet being built) follow its last descendant.
function insertParsed(records, document, unseen) {
  const open = [];
  function close(until) {
    while (open.length && open.at(-1).node._wire !== until) {
      const { node, popped } = open.pop();
      if (popped) {
        node._poppedOffStackOfOpenElements?.();
      }
    }
  }
  for (const { node: record, parent, before, popped, doctype } of records) {
    close(parent);
    const node = createParsedNode(record, doctype, document);
    if (record.contents !== null) {
      const created = [];
      const contentsDocument = node._templateContents._ownerDocument;
      node._templateContents = materializeFragment(record.contents, contentsDocument, node, created);
      runParserSteps(created);
    }
    if (unseen) {
      impl(parent)._insertIntoUnseenDocument(node, impl(before ?? -1));
    } else {
      impl(parent)._insert(node, impl(before ?? -1));
    }
    node._pushedOnStackOfOpenElements?.();
    open.push({ node, popped });
  }
  close(-1);
}

// html5ever parses into the arena and pauses after each script, which runs once what came before
// it is inserted. Without a browsing context no script runs, so there is nothing to pause for.
// `unseen` (DOMParser) skips the parts of insertion only an observer of the document could see.
function parseIntoDocument(markup, document, unseen = false) {
  const scripting = document._parseOptions.scriptingEnabled !== false;
  const w = wire(document);
  op_dom_parse_document(w, markup, scripting, Boolean(document._defaultView));
  for (let step; (step = op_dom_parse_step(w));) {
    if (step.quirks) {
      document._mode = step.quirks;
    }
    for (const [element, { ns, prefix, local, value }] of step.attrs) {
      setAttributeValue(impl(element), local, value, prefix, ns);
    }
    for (const [text, data] of step.text) {
      impl(text).appendData(data);
    }
    insertParsed(step.records, document, unseen);
    if (step.done) {
      break;
    }
  }
  return document;
}

module.exports = {
  parseFragment,
  parseIntoDocument
};
