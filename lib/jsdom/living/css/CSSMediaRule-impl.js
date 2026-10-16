"use strict";
const CSSConditionRuleImpl = require("./CSSConditionRule-impl.js").implementation;
const MediaList = require("../../../generated/idl/MediaList.js");

class CSSMediaRuleImpl extends CSSConditionRuleImpl {
  constructor(globalObject, args, privateData) {
    super(globalObject, args, privateData);
    this.media = MediaList.createImpl(globalObject, [], { owner: this });
  }

  get type() {
    return 4; // MEDIA_RULE
  }

  get matches() {
    return this._get("mediaMatches");
  }

  get conditionText() {
    return this.media.mediaText;
  }
}

exports.implementation = CSSMediaRuleImpl;
