"use strict";
const idlUtils = require("../../../generated/idl/utils.js");
const { call, throwIfError } = require("./helpers/rules.js");

// The media list of `owner`: a sheet, an `@media` rule, or an `@import`'s sheet.
class MediaListImpl {
  constructor(globalObject, args, { owner }) {
    this._globalObject = globalObject;
    this._owner = owner;
  }

  #get(field) {
    return call("op_css_get", this._owner._id, field);
  }

  #set(field, value) {
    return call("op_css_set", this._owner._id, field, value);
  }

  get _list() {
    return this.#get("mediaItems") ?? [];
  }

  get mediaText() {
    return this.#get("media") ?? "";
  }

  set mediaText(value) {
    this.#set("media", value);
  }

  get length() {
    return this._list.length;
  }

  item(index) {
    return this._list[index] ?? null;
  }

  appendMedium(medium) {
    this.#set("mediaAppend", medium);
  }

  deleteMedium(medium) {
    const removed = this.#set("mediaDelete", medium);
    throwIfError(this._globalObject, !removed && "NotFoundError", `"${medium}" was not found in the media list.`);
  }

  get [idlUtils.supportedPropertyIndices]() {
    return this._list.keys();
  }
}

exports.implementation = MediaListImpl;
