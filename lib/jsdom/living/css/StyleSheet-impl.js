"use strict";
const MediaList = require("../../../generated/idl/MediaList.js");
const { call } = require("./helpers/rules.js");

class StyleSheetImpl {
  #disabled = false;
  #media = null;

  constructor(globalObject, args, privateData = {}) {
    this._globalObject = globalObject;

    this.type = "text/css";
    this.href = privateData.href || null;
    this.title = privateData.title || null;

    this.ownerNode = privateData.ownerNode || null;
  }

  get media() {
    this.#media ??= MediaList.createImpl(this._globalObject, [], { owner: this });
    return this.#media;
  }

  get disabled() {
    return this.#disabled;
  }

  set disabled(value) {
    this.#disabled = value;
    call("op_css_sheet_set_disabled", this._id, value);
  }
}

exports.implementation = StyleSheetImpl;
