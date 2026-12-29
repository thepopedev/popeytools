/**
 * Motion Suite — Essential ES3-safe compatibility helpers.
 *
 * Helpers live under $.global.MotionSuiteHost.utils to avoid mutating
 * native built-in prototypes (Object, Array, String).
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;

  /**
   * Checks whether a value is an Array across ExtendScript realms.
   */
  function isArray(value) {
    return Object.prototype.toString.call(value) === "[object Array]";
  }

  /**
   * Checks own property existence without relying on obj.hasOwnProperty,
   * which can be shadowed by untrusted JSON object keys.
   */
  function hasOwn(obj, key) {
    if (obj === null || typeof obj !== "object") {
      return false;
    }
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /**
   * Trims leading and trailing ASCII whitespace (ES3 lacks String.prototype.trim).
   */
  function trim(str) {
    if (typeof str !== "string") {
      return "";
    }
    return str.replace(/^\s+|\s+$/g, "");
  }

  /**
   * Safe plain-object check excluding null and arrays.
   */
  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !isArray(value);
  }

  /**
   * Returns a string message from any thrown value in ExtendScript.
   */
  function getErrorMessage(err) {
    if (!err) {
      return "Unknown error";
    }
    if (typeof err === "string") {
      return err;
    }
    if (typeof err.message === "string" && err.message.length > 0) {
      return err.message;
    }
    if (typeof err.description === "string" && err.description.length > 0) {
      return err.description;
    }
    return String(err);
  }

  host.utils = {
    isArray: isArray,
    hasOwn: hasOwn,
    trim: trim,
    isPlainObject: isPlainObject,
    getErrorMessage: getErrorMessage
  };
})($.global);
