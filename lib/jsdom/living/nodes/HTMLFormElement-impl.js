"use strict";

const idlUtils = require("../../../generated/idl/utils.js");
const DOMException = require("../../../generated/idl/DOMException");
const { serializeURL } = require("whatwg-url");
const HTMLElementImpl = require("./HTMLElement-impl").implementation;
const { fireAnEvent } = require("../helpers/events");
const { formOwner, isListed, isSubmittable, isSubmitButton } = require("../helpers/form-controls");
const HTMLFormControlsCollection = require("../../../generated/idl/HTMLFormControlsCollection");
const { notImplementedMethod } = require("../../browser/not-implemented");
const SubmitEvent = require("../../../generated/idl/SubmitEvent");

const encTypes = new Set([
  "application/x-www-form-urlencoded",
  "multipart/form-data",
  "text/plain"
]);

const methods = new Set([
  "get",
  "post",
  "dialog"
]);

const constraintValidationPositiveResult = Symbol("positive");
const constraintValidationNegativeResult = Symbol("negative");

class HTMLFormElementImpl extends HTMLElementImpl {
  _getSubmittableElementNodes() {
    return this._getFormControlSearchRoot()._inclusiveDescendantsToArray(node => {
      if (!isSubmittable(node)) {
        return false;
      }

      return formOwner(node) === this;
    });
  }

  _getElementNodes() {
    return this._getFormControlSearchRoot()._inclusiveDescendantsToArray(node => {
      if (!isListed(node) || (node._localName === "input" && node.type === "image")) {
        return false;
      }

      return formOwner(node) === this;
    });
  }

  _getFormControlSearchRoot() {
    // formOwner() only associates controls outside this form's subtree through a non-empty ID.
    const id = this.getAttributeNS(null, "id");
    return id === null || id === "" ? this : this.getRootNode();
  }

  // https://html.spec.whatwg.org/multipage/forms.html#dom-form-elements
  get elements() {
    return HTMLFormControlsCollection.createImpl(this._globalObject, [], {
      element: this.getRootNode(),
      query: () => this._getElementNodes()
    });
  }

  [idlUtils.indexedGet](index) {
    return this._getElementNodes()[index] || null;
  }

  get [idlUtils.supportedPropertyIndices]() {
    return Object.keys(this._getElementNodes());
  }

  get length() {
    return this.elements.length;
  }

  _doRequestSubmit(submitter) {
    if (!this.isConnected) {
      return;
    }

    this.requestSubmit(submitter);
  }

  submit() {
    notImplementedMethod(this._ownerDocument._defaultView, "HTMLFormElement", "submit");
  }

  requestSubmit(submitter = null) {
    if (submitter !== null) {
      if (!isSubmitButton(submitter)) {
        throw new TypeError("The specified element is not a submit button");
      }
      if (submitter.form !== this) {
        throw DOMException.create(this._globalObject, [
          "The specified element is not owned by this form element",
          "NotFoundError"
        ]);
      }
    }

    // https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#form-submission-algorithm
    // Step 6.3: if form doesn't have the 'novalidate' attribute, validate it and abort submission if form is invalid
    if (!this.hasAttributeNS(null, "novalidate") && !this.reportValidity()) {
      return;
    }

    if (!fireAnEvent("submit", this, SubmitEvent, { bubbles: true, cancelable: true, submitter })) {
      return;
    }

    // mini: delegates the actual submission fetch
    // and document replacement to the embedder, since jsdom has no navigation implementation
    // of its own here. Runs for both an explicit requestSubmit() call and a real click on a
    // submit button/input (whose activation behaviour calls requestSubmit(submitter) here
    // too). Falls back to the original not-implemented behaviour if the embedder never
    // installed a hook (e.g. jsdom used standalone, outside mini).
    const hook = globalThis.__mini && globalThis.__mini.formSubmitFetch;
    if (!hook) {
      notImplementedMethod(this._ownerDocument._defaultView, "HTMLFormElement", "requestSubmit");
      return;
    }
    // this/submitter are jsdom impl objects here, not the public DOM wrappers the hook (and
    // anything it passes to FormData()) needs.
    hook(idlUtils.wrapperForImpl(this), submitter && idlUtils.wrapperForImpl(submitter));
  }

  _doReset() {
    if (!this.isConnected) {
      return;
    }

    this.reset();
  }

  reset() {
    if (!fireAnEvent("reset", this, undefined, { bubbles: true, cancelable: true })) {
      return;
    }

    for (const el of this.elements) {
      if (typeof el._formReset === "function") {
        el._formReset();
      }
    }
  }

  get method() {
    let method = this.getAttributeNS(null, "method");
    if (method) {
      method = method.toLowerCase();
    }

    if (methods.has(method)) {
      return method;
    }
    return "get";
  }

  set method(V) {
    this.setAttributeNS(null, "method", V);
  }

  get enctype() {
    let type = this.getAttributeNS(null, "enctype");
    if (type) {
      type = type.toLowerCase();
    }

    if (encTypes.has(type)) {
      return type;
    }
    return "application/x-www-form-urlencoded";
  }

  set enctype(V) {
    this.setAttributeNS(null, "enctype", V);
  }

  get action() {
    const attributeValue = this.getAttributeNS(null, "action");
    if (attributeValue === null || attributeValue === "") {
      return this._ownerDocument.URL;
    }
    const urlRecord = this._ownerDocument.encodingParseAURL(attributeValue);
    if (urlRecord === null) {
      return attributeValue;
    }
    return serializeURL(urlRecord);
  }

  set action(V) {
    this.setAttributeNS(null, "action", V);
  }

  // If the checkValidity() method is invoked, the user agent must statically validate the
  // constraints of the form element, and return true if the constraint validation returned
  // a positive result, and false if it returned a negative result.
  checkValidity() {
    return this._staticallyValidateConstraints().result === constraintValidationPositiveResult;
  }

  // https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#interactively-validate-the-constraints
  reportValidity() {
    return this.checkValidity();
  }

  // https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#statically-validate-the-constraints
  _staticallyValidateConstraints() {
    const controls = [];
    for (const el of this.elements) {
      if (el.form === this && isSubmittable(el)) {
        controls.push(el);
      }
    }

    const invalidControls = [];

    for (const control of controls) {
      if (control._isCandidateForConstraintValidation() && !control._satisfiesConstraints()) {
        invalidControls.push(control);
      }
    }

    if (invalidControls.length === 0) {
      return { result: constraintValidationPositiveResult };
    }

    const unhandledInvalidControls = [];
    for (const invalidControl of invalidControls) {
      const notCancelled = fireAnEvent("invalid", invalidControl, undefined, { cancelable: true });
      if (notCancelled) {
        unhandledInvalidControls.push(invalidControl);
      }
    }

    return { result: constraintValidationNegativeResult, unhandledInvalidControls };
  }
}

module.exports = {
  implementation: HTMLFormElementImpl
};
