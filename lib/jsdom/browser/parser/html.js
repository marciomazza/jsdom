"use strict";

const parse5 = require("parse5");

const { createElement } = require("../../living/helpers/create-element");
const { HTML_NS } = require("../../living/helpers/namespaces");
const { materialize, setTemplateContents } = require("../../living/helpers/dom-tree");
const { updateRadioButtonGroupsForTreeChange } = require("../../living/helpers/form-controls");

const DocumentType = require("../../../generated/idl/DocumentType");
const DocumentFragment = require("../../../generated/idl/DocumentFragment");
const Text = require("../../../generated/idl/Text");
const Comment = require("../../../generated/idl/Comment");

const attributes = require("../../living/attributes");
const nodeTypes = require("../../living/node-type");

/* global Deno */
/* eslint-disable camelcase -- the native op names */
const { op_dom_attr_value, op_dom_attrs, op_dom_parse_fragment, op_dom_tree_records } = Deno.core.ops;

const serializationAdapter = require("../../living/domparsing/parse5-adapter-serialization");
const {
  customElementReactionsStack, invokeCEReactions, lookupCEDefinition
} = require("../../living/helpers/custom-elements");


class JSDOMParse5Adapter {
  constructor(documentImpl, options = {}) {
    this._documentImpl = documentImpl;
    this._globalObject = documentImpl._globalObject;
    this._fragment = options.fragment || false;

    // Since the createElement hook doesn't provide the parent element, we keep track of this using _currentElement:
    // https://github.com/inikulin/parse5/issues/285.
    this._currentElement = undefined;
  }

  _ownerDocument() {
    const { _currentElement } = this;

    // The _currentElement is undefined when parsing elements at the root of the document.
    if (_currentElement) {
      return _currentElement.localName === "template" && _currentElement.namespaceURI === HTML_NS ?
        _currentElement.content._ownerDocument :
        _currentElement._ownerDocument;
    }

    return this._documentImpl;
  }

  createDocument() {
    // parse5's model assumes that parse(html) will call into here to create the new Document, then return it. However,
    // jsdom's model assumes we can create a Window (and through that create an empty Document), do some other setup
    // stuff, and then parse, stuffing nodes into that Document as we go. So to adapt between these two models, we just
    // return the already-created Document when asked by parse5 to "create" a Document.
    return this._documentImpl;
  }

  createDocumentFragment() {
    const ownerDocument = this._ownerDocument();
    return DocumentFragment.createImpl(this._globalObject, [], { ownerDocument });
  }

  // https://html.spec.whatwg.org/#create-an-element-for-the-token
  createElement(localName, namespace, attrs) {
    const ownerDocument = this._ownerDocument();

    const isAttribute = attrs.find(attr => attr.name === "is");
    const isValue = isAttribute ? isAttribute.value : null;

    const definition = lookupCEDefinition(ownerDocument, namespace, localName);

    let willExecuteScript = false;
    if (definition !== null && !this._fragment) {
      willExecuteScript = true;
    }

    if (willExecuteScript) {
      ownerDocument._throwOnDynamicMarkupInsertionCounter++;
      customElementReactionsStack.push([]);
    }

    const element = createElement(ownerDocument, localName, namespace, null, isValue, willExecuteScript);
    this.adoptAttributes(element, attrs);

    if (willExecuteScript) {
      const queue = customElementReactionsStack.pop();
      invokeCEReactions(queue);
      ownerDocument._throwOnDynamicMarkupInsertionCounter--;
    }

    if ("_parserInserted" in element) {
      element._parserInserted = true;
    }

    return element;
  }

  createCommentNode(data) {
    const ownerDocument = this._ownerDocument();
    return Comment.createImpl(this._globalObject, [], { data, ownerDocument });
  }

  appendChild(parentNode, newNode) {
    parentNode._append(newNode);
  }

  insertBefore(parentNode, newNode, referenceNode) {
    parentNode._insert(newNode, referenceNode);
  }

  setTemplateContent(templateElement, contentFragment) {
    // This code makes the glue between jsdom and parse5 HTMLTemplateElement parsing:
    //
    // * jsdom during the construction of the HTMLTemplateElement (for example when create via
    //   `document.createElement("template")`), creates a DocumentFragment and set it into _templateContents.
    // * parse5 when parsing a <template> tag creates an HTMLTemplateElement (`createElement` adapter hook) and also
    //   create a DocumentFragment (`createDocumentFragment` adapter hook).
    //
    // At this point we now have to replace the one created in jsdom with one created by parse5.
    const { _ownerDocument, _host } = templateElement._templateContents;
    contentFragment._ownerDocument = _ownerDocument;
    contentFragment._host = _host;

    setTemplateContents(templateElement, contentFragment);
  }

  setDocumentType(document, name, publicId, systemId) {
    const ownerDocument = this._ownerDocument();
    const documentType = DocumentType.createImpl(this._globalObject, [], { name, publicId, systemId, ownerDocument });

    document._append(documentType);
  }

  setDocumentMode(document, mode) {
    // TODO: the rest of jsdom ignores this
    document._mode = mode;
  }

  detachNode(node) {
    node.remove();
  }

  insertText(parentNode, text) {
    const { lastChild } = parentNode;
    if (lastChild && lastChild.nodeType === nodeTypes.TEXT_NODE) {
      lastChild.data += text;
    } else {
      const ownerDocument = this._ownerDocument();
      const textNode = Text.createImpl(this._globalObject, [], { data: text, ownerDocument });
      parentNode._append(textNode);
    }
  }

  insertTextBefore(parentNode, text, referenceNode) {
    const { previousSibling } = referenceNode;
    if (previousSibling && previousSibling.nodeType === nodeTypes.TEXT_NODE) {
      previousSibling.data += text;
    } else {
      const ownerDocument = this._ownerDocument();
      const textNode = Text.createImpl(this._globalObject, [], { data: text, ownerDocument });
      parentNode._insert(textNode, referenceNode);
    }
  }

  adoptAttributes(element, attrs) {
    for (const attr of attrs) {
      const prefix = attr.prefix === "" ? null : attr.prefix;
      attributes.setAttributeValue(element, attr.name, attr.value, prefix, attr.namespace);
    }
  }

  onItemPush(after) {
    this._currentElement = after;
    after._pushedOnStackOfOpenElements?.();
  }

  onItemPop(before, newTop) {
    this._currentElement = newTop;
    before._poppedOffStackOfOpenElements?.();
  }
}

// Assign shared adapters with serializer.
Object.assign(JSDOMParse5Adapter.prototype, serializationAdapter);

// A `<form>` among the context's inclusive ancestors keeps a nested `<form>` tag from opening
// one, as parse5 checks it: by qualified name, in any namespace.
function inForm(contextElement) {
  for (let node = contextElement; node; node = node.parentNode) {
    if (node._qualifiedName === "form") {
      return true;
    }
  }
  return false;
}

function createNode(record, ownerDocument) {
  const { _globalObject } = ownerDocument;
  switch (record.type) {
    case nodeTypes.ELEMENT_NODE: {
      const isValue = op_dom_attr_value(record.id, "", "is") ?? null;
      const element = createElement(ownerDocument, record.name, record.ns, null, isValue, false);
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
    created.push(node);
    if (record.contents !== null) {
      const contentsDocument = node._templateContents._ownerDocument;
      node._templateContents = materializeFragment(record.contents, contentsDocument, node, created);
    }
  }
  return fragment;
}

// What the parse5 adapter's attribute writes and appends change on brand-new nodes of a
// detached fragment; nothing is connected or observed yet.
function runParserSteps(nodes) {
  for (const node of nodes) {
    if (node.nodeType === nodeTypes.ELEMENT_NODE) {
      for (const { ns, local, value } of op_dom_attrs(node._wire)) {
        node._attributeChangeSteps(local, null, value, ns);
      }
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
  const w = op_dom_parse_fragment(
    markup,
    contextElement._localName,
    contextElement._namespaceURI ?? "",
    inForm(contextElement),
    scripting
  );
  const created = [];
  const fragment = materializeFragment(w, ownerDocument, null, created);
  runParserSteps(created);
  return fragment;
}

function parseIntoDocument(markup, ownerDocument) {
  const config = {
    ...ownerDocument._parseOptions,
    treeAdapter: new JSDOMParse5Adapter(ownerDocument)
  };

  return parse5.parse(markup, config);
}

module.exports = {
  parseFragment,
  parseIntoDocument
};
