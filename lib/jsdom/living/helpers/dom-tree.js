"use strict";

// Portions adapted from SymbolTree (https://github.com/jsdom/js-symbol-tree).
// Copyright (c) 2015 Joris van der Wel
// Licensed under the MIT license; see LICENSE.txt.

const DOMException = require("../../../generated/idl/DOMException");
const NODE_DOCUMENT_POSITION = require("../node-document-position");
const { HTML_NS } = require("./namespaces");

/* global Deno */
/* eslint-disable camelcase -- the native op names */

// The tree lives in miniclient's native arena, so the arena is the only structural store.
// Nodes cross the boundary as wire ids: `impls[wire]` weakly holds the impl, `node._wire` its slot.
// A slot is only allocated when a node joins a tree or gains children, so reading the tree
// never allocates one for an Attr or a new node. Mutations here only change links:
// NodeImpl handles validation, adoption, ranges, observers, slots, and reactions.
const {
  op_dom_child_count,
  op_dom_child_ids,
  op_dom_create,
  op_dom_create_document,
  op_dom_first_child,
  op_dom_following,
  op_dom_get_by_id,
  op_dom_index,
  op_dom_insert,
  op_dom_last_child,
  op_dom_named_keys,
  op_dom_next_sibling,
  op_dom_parent_id,
  op_dom_preceding,
  op_dom_prev_sibling,
  op_dom_query,
  op_dom_release,
  op_dom_remove,
  op_dom_set_checked,
  op_dom_set_data,
  op_dom_set_is_value,
  op_dom_set_template_contents,
  op_dom_tree_ids
} = Deno.core.ops;

let impls = [];
let materialized = 0;
let bindsUntilSweep = 1024;

function bind(node, w) {
  node._wire = w;
  impls[w] = new WeakRef(node);
  materialized++;
  if (--bindsUntilSweep === 0) {
    sweep();
  }
}

// Hands the slots of collected impls back in one call. Sweeping again only after half as many
// binds as slots keeps the scan amortized constant per bind.
function sweep() {
  const dead = [];
  for (let w = 0; w < impls.length; w++) {
    if (impls[w] !== undefined && impls[w].deref() === undefined) {
      impls[w] = undefined;
      dead.push(w);
    }
  }
  if (dead.length > 0) {
    op_dom_release(new Uint32Array(dead));
  }
  bindsUntilSweep = Math.max(1024, impls.length >> 1);
}

function link(parentNode, child) {
  unlink(child);
  child._treeParent = parentNode;
  (parentNode._treeChildren ??= new Set()).add(child);
}

function unlink(node) {
  node._treeParent?._treeChildren.delete(node);
  node._treeParent = null;
}

// Created on the first insertion, not in the constructor: NodeImpl's subclasses only set
// `nodeType` and the local name after NodeImpl's constructor ran.
function wire(node) {
  if (node._wire < 0) {
    bind(node, createSlot(node));
  }
  return node._wire;
}

// Binds a freshly constructed impl to the existing arena node `w`. Its constructor saw no slot,
// so no attributes or children, as under parse5; `elementSlot` never runs, so `is` is set here.
function materialize(node, w) {
  bind(node, w);
  if (node._isValue) {
    op_dom_set_is_value(w, node._isValue);
  }
  return node;
}

function materializedCount() {
  return materialized;
}

function createSlot(node) {
  switch (node.nodeType) {
    case 1:
      return elementSlot(node);
    case 3:
    case 4:
    case 8:
      return adoptData(node, op_dom_create(node.nodeType, node._ownData, "", ""));
    case 7: {
      const slot = op_dom_create(7, node.target, "", "");
      op_dom_set_data(slot, node._ownData);
      return adoptData(node, slot);
    }
    case 9:
      return op_dom_create_document(node._parsingMode === "html");
    case 10:
      return op_dom_create(10, node.name, "", "");
    default:
      return op_dom_create(node.nodeType, "", "", "");
  }
}

// `is` and a template's contents are set before the slot exists; the serializer needs both.
function elementSlot(node) {
  const slot = op_dom_create(1, node._localName, node._namespaceURI ?? "", node._prefix ?? "");
  if (node._isValue) {
    op_dom_set_is_value(slot, node._isValue);
  }
  if (node._templateContents !== undefined) {
    op_dom_set_template_contents(slot, wire(node._templateContents));
  }
  if (node._checkedness || node._selectedness) {
    op_dom_set_checked(slot, true);
  }
  return slot;
}

// An input's checkedness or an option's selectedness, mirrored for `:checked`. A node without a
// slot yet gets it from `elementSlot`.
function setChecked(node, checked) {
  if (node._wire >= 0) {
    op_dom_set_checked(node._wire, checked);
  }
}

// The HTML parser swaps in its own fragment, possibly after the template got its slot.
function setTemplateContents(template, contents) {
  template._templateContents = contents;
  if (template._wire >= 0) {
    op_dom_set_template_contents(template._wire, wire(contents));
  }
}

// From here on the arena holds the data (CharacterData-impl.js).
function adoptData(node, slot) {
  node._ownData = undefined;
  return slot;
}

function impl(w) {
  return w < 0 ? null : impls[w]?.deref();
}

// A node without a slot has no parent, siblings or children, so every read short-circuits.
function read(op, node) {
  return node._wire < 0 ? null : impl(op(node._wire));
}

let scratch = new Uint32Array(1024);

// One op call per batched read; the result is copied out, so nested reads can reuse `scratch`.
// A negative count from `op` is a status code, returned as is.
function batch(op, node, ...args) {
  if (node._wire < 0) {
    return [node];
  }
  let n = op(node._wire, ...args, scratch);
  if (n > scratch.length) {
    scratch = new Uint32Array(Math.max(n, scratch.length * 2));
    n = op(node._wire, ...args, scratch);
  }
  if (n < 0) {
    return n;
  }
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = impls[scratch[i]]?.deref();
  }
  return out;
}

function parent(node) {
  return read(op_dom_parent_id, node);
}

function firstChild(node) {
  return read(op_dom_first_child, node);
}

function lastChild(node) {
  return read(op_dom_last_child, node);
}

function nextSibling(node) {
  return read(op_dom_next_sibling, node);
}

function previousSibling(node) {
  return read(op_dom_prev_sibling, node);
}

function childCount(node) {
  return node._wire < 0 ? 0 : op_dom_child_count(node._wire);
}

function rootWire(root) {
  return root === null ? -1 : root._wire;
}

function nextAfterSubtree(node, root) {
  return node._wire < 0 ? null : impl(op_dom_following(node._wire, rootWire(root), true));
}

function nextInTree(node, root) {
  return node._wire < 0 ? null : impl(op_dom_following(node._wire, rootWire(root), false));
}

function previousInTree(node, root) {
  if (node === root || node._wire < 0) {
    return null;
  }
  return impl(op_dom_preceding(node._wire, rootWire(root)));
}

// Collection refreshes read each list in one op call.
function childrenToArray(node, filter) {
  if (node._wire < 0) {
    return [];
  }
  const children = batch(op_dom_child_ids, node);
  return filter === undefined ? children : children.filter(filter);
}

// `node` is either `root` itself or its first child, choosing an inclusive or exclusive walk.
function descendantsToArray(root, node, filter) {
  if (node === null) {
    return [];
  }
  const nodes = batch(op_dom_tree_ids, root);
  if (node !== root) {
    nodes.shift();
  }
  return filter === undefined ? nodes : nodes.filter(filter);
}

const QUERY = { first: 0, all: 1, closest: 2, matches: 3 };

const NO_FORM_STATE = new Uint32Array(0);

// The impls the native matcher selects from `node` in `mode`. A node without a slot gets one,
// as it has no attributes or children to lose. Throws a SyntaxError for an invalid selector.
function query(node, selectors, mode) {
  wire(node);
  const doc = node._ownerDocument;
  const html = doc._parsingMode === "html";
  const quirks = html && doc.compatMode === "BackCompat";
  const focus = doc._lastFocusedElement?._wire ?? -1;
  const target = targetWire(doc);
  function run(has, state) {
    return batch(op_dom_query, node, selectors, mode, html, quirks, focus, target, has, state);
  }
  let hits = run(false, NO_FORM_STATE);
  if (hits === -1) {
    hits = run(true, formState(node, scratch[0]));
    if (hits === -1) {
      throw new Error(`'${selectors}' still asks for form state after it was sent`);
    }
  }
  if (hits === -2) {
    const message = `'${selectors}' is not a valid selector`;
    throw DOMException.create(node._globalObject, [message, "SyntaxError"]);
  }
  return hits;
}

// Bit `i` stands for miniclient's `FORM_FLAGS[i]`.
const FORM_STATE = { valid: 1, invalid: 2, inRange: 4, outOfRange: 8, placeholderShown: 16, indeterminate: 32 };

// https://html.spec.whatwg.org/multipage/input.html#do-not-apply
const PLACEHOLDER_TYPES = new Set(["text", "search", "url", "tel", "email", "password", "number"]);

// The `wanted` validity and value state jsdom alone holds, for every element in `node`'s tree:
// wire and `FORM_STATE` bits in turn. Taken per query that reads it, so it is never stale.
function formState(node, wanted) {
  const validity = wanted & (FORM_STATE.valid | FORM_STATE.invalid);
  const range = wanted & (FORM_STATE.inRange | FORM_STATE.outOfRange);
  // Required here: form-controls pulls in generated wrappers that load this module.
  const { formOwner, isSubmittable } = require("./form-controls");
  let root = node;
  for (let p = parent(root); p !== null; p = parent(p)) {
    root = p;
  }
  const bits = new Map();
  function set(el, bit) {
    bits.set(el, (bits.get(el) ?? 0) | bit);
  }
  const invalidOwners = new Set();
  const groups = [];
  for (const el of descendantsToArray(root, root)) {
    if (el.nodeType !== 1 || el._namespaceURI !== HTML_NS) {
      continue;
    }
    const name = el._localName;
    const input = name === "input";
    if (validity && (name === "form" || name === "fieldset")) {
      groups.push(el);
    }
    const candidate = (validity || range) && isSubmittable(el) && el._isCandidateForConstraintValidation();
    if (candidate && validity) {
      const valid = el._satisfiesConstraints();
      set(el, valid ? FORM_STATE.valid : FORM_STATE.invalid);
      if (!valid) {
        invalidOwners.add(formOwner(el));
        for (let a = parent(el); a !== null; a = parent(a)) {
          if (a._localName !== "fieldset") {
            continue;
          }
          if (invalidOwners.has(a)) {
            break;
          }
          invalidOwners.add(a);
        }
      }
    }
    if (candidate && range && input && (el._minimum !== null || el._maximum !== null)) {
      const outside = el.validity.rangeUnderflow || el.validity.rangeOverflow;
      set(el, outside ? FORM_STATE.outOfRange : FORM_STATE.inRange);
    }
    if ((wanted & FORM_STATE.placeholderShown) && el.value === "" &&
        (name === "textarea" || (input && PLACEHOLDER_TYPES.has(el.type))) &&
        el.hasAttributeNS(null, "placeholder")) {
      set(el, FORM_STATE.placeholderShown);
    }
    if ((wanted & FORM_STATE.indeterminate) && (
      (input && el.type === "checkbox" && el.indeterminate) ||
      (input && el.type === "radio" && !el._someInRadioGroup("checked")) ||
      (name === "progress" && !el.hasAttributeNS(null, "value")))) {
      set(el, FORM_STATE.indeterminate);
    }
  }
  // A form is invalid when a control it owns is; a fieldset when one it contains is.
  for (const el of groups) {
    set(el, invalidOwners.has(el) ? FORM_STATE.invalid : FORM_STATE.valid);
  }
  const out = new Uint32Array(bits.size * 2);
  let i = 0;
  for (const [el, b] of bits) {
    out[i++] = el._wire;
    out[i++] = b;
  }
  return out;
}

// The computed value of each of `props` on `element`, from the native style engine; "" for
// every one when the element sits in no document. The op is looked up per call, as the snapshot
// is built without it.
function computedValues(element, props, pseudo = null) {
  if (element._wire < 0) {
    return props.map(() => "");
  }
  const doc = element._ownerDocument;
  const focus = doc._lastFocusedElement?._wire ?? -1;
  // shortcut: Stylo has no ::picker(select); primary style preserves its initial values until it does.
  const nativePseudo = pseudo === "::picker(select)" ? "" : pseudo ?? "";
  const base = doc.baseURLSerialized();
  const run = state => Deno.core.ops.op_css_computed_values(
    element._wire, focus, targetWire(doc), props, base, nativePseudo, state
  );
  const values = run(null);
  // A number is the form-state bits the sheets read; send a snapshot of them and ask again.
  return typeof values === "number" ? run(Array.from(formState(element, values))) : values;
}

// A declaration block's text, read and edited by the native style engine against `base`. The
// set and remove ops return the new text, or null when the block is unchanged.
const declarations = {
  text: (text, base) => Deno.core.ops.op_css_declarations_text(text, base),
  names: (text, base) => Deno.core.ops.op_css_declaration_names(text, base),
  value: (text, base, property) => Deno.core.ops.op_css_declaration_value(text, base, property),
  set(text, base, property, value, important) {
    return Deno.core.ops.op_css_set_declaration(text, base, property, value, important);
  },
  remove: (text, base, property) => Deno.core.ops.op_css_remove_declaration(text, base, property)
};

// The longhands `element`'s computed style enumerates: every one, fetched once per isolate, or
// none when the element sits in no document, as its values are all "" then.
let longhands;
const supportedPseudos = new Set([
  "::after", "::before", "::selection", "::first-letter", "::backdrop", "::details-content",
  "::marker", "::color-swatch", "::file-selector-button", "::placeholder", "::slider-fill",
  "::slider-thumb", "::slider-track", "::-moz-progress-bar"
]);
function computedLonghands(element, pseudo = null) {
  if (element._wire < 0 || (pseudo !== null && !supportedPseudos.has(pseudo.toLowerCase()))) {
    return [];
  }
  longhands ??= Deno.core.ops.op_css_computed_longhands();
  return longhands;
}

// The first element in `document`'s tree, in tree order, whose `id` is `id`.
function elementById(document, id) {
  return impl(op_dom_get_by_id(wire(document), id));
}

// The elements of `root`'s inclusive subtree that name window properties, with the `id` and
// `name` they answer to, read in one op call.
function namedKeys(root) {
  if (root._wire < 0) {
    return [];
  }
  return op_dom_named_keys(root._wire).map(([w, id, name]) => ({ element: impl(w), id, name }));
}

// The element the URL's fragment indicates: the raw fragment first, then percent-decoded.
// `a[name]` anchors are not indicated, as no browser test navigates to one.
function targetWire(doc) {
  const { fragment } = doc._URL;
  if (!fragment) {
    return -1;
  }
  let target = doc.getElementById(fragment);
  if (target === null) {
    try {
      target = doc.getElementById(decodeURIComponent(fragment));
    } catch {
      // A malformed escape indicates nothing beyond the raw fragment.
    }
  }
  return target?._wire ?? -1;
}

function treeIndex(node) {
  return node._wire < 0 ? -1 : op_dom_index(node._wire);
}

function appendChild(node, child) {
  op_dom_insert(wire(node), wire(child), -1);
  link(node, child);
  return child;
}

function insertBefore(reference, child) {
  const parentWire = op_dom_parent_id(reference._wire);
  op_dom_insert(parentWire, wire(child), reference._wire);
  link(impl(parentWire), child);
  return child;
}

function remove(node) {
  if (node._wire >= 0) {
    op_dom_remove(node._wire);
  }
  unlink(node);
  return node;
}

// A snapshot binds wire ids in the build's arena; a restored runtime starts with a fresh,
// empty arena that reuses those ids, so the bindings must not survive the snapshot.
function clearBindings() {
  impls = [];
  materialized = 0;
  bindsUntilSweep = 1024;
}


function lastInclusiveDescendant(node) {
  let child;
  while ((child = node.lastChild)) {
    node = child;
  }
  return node;
}

// Iterators capture the next light-tree node before yielding the current one.
// This matters when a consumer removes or moves the current/next node.
class ChildrenIterator extends Iterator {
  constructor(next) {
    super();
    this.current = next;
  }

  next() {
    const value = this.current;
    if (value === null) {
      return { value: undefined, done: true };
    }
    this.current = value.nextSibling;
    return { value, done: false };
  }
}

class DescendantsIterator extends Iterator {
  constructor(root, next) {
    super();
    this.root = root;
    this.current = next;
  }

  next() {
    const value = this.current;
    if (value === null) {
      return { value: undefined, done: true };
    }
    this.current = nextInTree(value, this.root);
    return { value, done: false };
  }
}

// https://dom.spec.whatwg.org/#concept-shadow-including-descendant
class ShadowIncludingIterator extends DescendantsIterator {
  constructor(root) {
    super(root, root);
    this.previous = null;
    this.stack = null;
  }

  next() {
    // A host's shadow root is inspected after visiting the host. Its light-tree
    // successor was captured before visiting it. Keep both mutation semantics.
    if (this.previous && this.previous._shadowRoot) {
      this.stack ||= [];
      this.stack.push(this.root, this.current);
      this.root = this.previous._shadowRoot;
      this.current = this.root;
    }
    while (this.current === null && this.stack && this.stack.length > 0) {
      this.current = this.stack.pop();
      this.root = this.stack.pop();
    }
    const value = this.current;
    this.previous = value;
    if (value === null) {
      return { value: undefined, done: true };
    }
    this.current = nextInTree(value, this.root);
    return { value, done: false };
  }
}

function compareTreePosition(left, right) {
  if (left === right) {
    return 0;
  }
  // NodeImpl represents an unattached Attr by its null owner element.
  if (left === null || right === null) {
    return NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_DISCONNECTED;
  }

  const leftParent = left.parentNode;
  const rightParent = right.parentNode;
  if (leftParent === rightParent) {
    if (leftParent === null) {
      return NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_DISCONNECTED;
    }
    return left._treeIndex() < right._treeIndex() ?
      NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_FOLLOWING :
      NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_PRECEDING;
  }
  // When one node is a root, only the other node's root is needed. Avoid
  // counting depths and comparing ancestors on every step of a deep chain.
  if (leftParent === null) {
    return rightParent.getRootNode() === left ?
      NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_CONTAINED_BY | NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_FOLLOWING :
      NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_DISCONNECTED;
  }
  if (rightParent === null) {
    return leftParent.getRootNode() === right ?
      NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_CONTAINS | NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_PRECEDING :
      NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_DISCONNECTED;
  }

  const { ancestor, leftChild, rightChild } = commonAncestorInfo(left, right);
  if (ancestor === null) {
    return NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_DISCONNECTED;
  }
  if (ancestor === left) {
    return NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_CONTAINED_BY | NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_FOLLOWING;
  }
  if (ancestor === right) {
    return NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_CONTAINS | NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_PRECEDING;
  }
  return leftChild._treeIndex() < rightChild._treeIndex() ?
    NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_FOLLOWING :
    NODE_DOCUMENT_POSITION.DOCUMENT_POSITION_PRECEDING;
}

// Return the common ancestor and its child on each path. A child is null when that endpoint is the ancestor itself.
function commonAncestorInfo(left, right) {
  if (left === right) {
    return { ancestor: left, leftChild: null, rightChild: null };
  }
  if (left.parentNode === right.parentNode) {
    return { ancestor: left.parentNode, leftChild: left, rightChild: right };
  }

  // Walk together so equally deep nodes can stop at their common ancestor.
  // Keep the paths for unequal depths instead of walking the DOM links twice.
  const leftAncestors = [];
  const rightAncestors = [];
  let a = left;
  let b = right;
  while (a !== null || b !== null) {
    if (a === right) {
      return { ancestor: right, leftChild: leftAncestors.at(-1), rightChild: null };
    }
    if (b === left) {
      return { ancestor: left, leftChild: null, rightChild: rightAncestors.at(-1) };
    }
    if (a === b) {
      return { ancestor: a, leftChild: leftAncestors.at(-1), rightChild: rightAncestors.at(-1) };
    }
    if (a !== null) {
      leftAncestors.push(a);
      a = a.parentNode;
    }
    if (b !== null) {
      rightAncestors.push(b);
      b = b.parentNode;
    }
  }
  let i = leftAncestors.length - 1;
  let j = rightAncestors.length - 1;
  if (leftAncestors[i] !== rightAncestors[j]) {
    return { ancestor: null, leftChild: null, rightChild: null };
  }
  // Neither node is an ancestor of the other, so the paths diverge before
  // either array is exhausted.
  while (leftAncestors[i] === rightAncestors[j]) {
    --i;
    --j;
  }
  return { ancestor: leftAncestors[i + 1], leftChild: leftAncestors[i], rightChild: rightAncestors[j] };
}

module.exports = {
  ChildrenIterator, DescendantsIterator, ShadowIncludingIterator,
  childrenToArray, descendantsToArray, elementById, namedKeys,
  parent, firstChild, lastChild, nextSibling, previousSibling, childCount,
  nextInTree, nextAfterSubtree, previousInTree, lastInclusiveDescendant,
  compareTreePosition, commonAncestorInfo,
  treeIndex, appendChild, insertBefore, remove, link, computedValues, declarations, computedLonghands,
  QUERY, query, impl, wire, materialize, materializedCount, setChecked, setTemplateContents, clearBindings
};
