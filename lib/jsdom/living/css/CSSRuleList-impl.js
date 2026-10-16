"use strict";
const idlUtils = require("../../../generated/idl/utils.js");
const { call, createRule, throwIfError } = require("./helpers/rules.js");

// The rules of `owner` (a sheet or a rule) as JS objects, made on first read and kept in step
// with the insertions and deletions made through this list.
class CSSRuleListImpl {
  #list = null;

  constructor(globalObject, args, { owner, parentRule = null }) {
    this._globalObject = globalObject;
    this._owner = owner;
    this._parentRule = parentRule;
  }

  get #sheet() {
    return this._parentRule ? this._parentRule.parentStyleSheet : this._owner;
  }

  get _list() {
    this.#list ??= (call("op_css_rules", this._owner._id) ?? []).map(entry => {
      return createRule(this._globalObject, entry, this._parentRule, this.#sheet);
    });
    return this.#list;
  }

  get length() {
    return this._list.length;
  }

  item(index) {
    return this._list[index] || null;
  }

  get [idlUtils.supportedPropertyIndices]() {
    return this._list.keys();
  }

  // https://drafts.csswg.org/cssom/#insert-a-css-rule
  _insert(rule, index) {
    const entry = call("op_css_rule_insert", this._owner._id, rule, index);
    throwIfError(this._globalObject, entry[0] === 0 && entry[1], "The rule cannot be inserted.");
    this.#list?.splice(index, 0, createRule(this._globalObject, entry, this._parentRule, this.#sheet));
    return index;
  }

  // https://drafts.csswg.org/cssom/#remove-a-css-rule
  _remove(index) {
    throwIfError(this._globalObject, call("op_css_rule_delete", this._owner._id, index), "The rule cannot be removed.");
    const [removed] = this.#list?.splice(index, 1) ?? [];
    if (removed) {
      removed.parentRule = null;
      leaveSheet(removed);
    }
  }

  // The owner's rules were replaced; the old objects leave it.
  _reset() {
    for (const rule of this.#list ?? []) {
      rule.parentRule = null;
      leaveSheet(rule);
    }
    this.#list = null;
  }

  _leaveSheet() {
    for (const rule of this.#list ?? []) {
      leaveSheet(rule);
    }
  }
}

// Nested rules keep their parent rule but, like it, no longer belong to a sheet.
function leaveSheet(rule) {
  rule.parentStyleSheet = null;
  rule.cssRules?._leaveSheet();
}

exports.implementation = CSSRuleListImpl;
