/**
 * Motion Suite — ES3-safe JSON parser and stringifier.
 *
 * Inspired by Douglas Crockford's public-domain json2.js design, implemented
 * with a recursive-descent parser (no eval) and without mutating built-in
 * prototypes (Object, Array, String, Number, Boolean, Date).
 *
 * Attached to: $.global.MotionSuiteHost.JSON
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;

  function isArray(value) {
    return Object.prototype.toString.call(value) === "[object Array]";
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function padHex4(code) {
    var hex = code.toString(16);
    while (hex.length < 4) {
      hex = "0" + hex;
    }
    return "\\u" + hex;
  }

  function quoteString(str) {
    var out = "\"";
    var i;
    var ch;
    var code;

    for (i = 0; i < str.length; i++) {
      ch = str.charAt(i);
      if (ch === "\b") {
        out += "\\b";
      } else if (ch === "\f") {
        out += "\\f";
      } else if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        out += "\\r";
      } else if (ch === "\t") {
        out += "\\t";
      } else if (ch === "\"") {
        out += "\\\"";
      } else if (ch === "\\") {
        out += "\\\\";
      } else {
        code = str.charCodeAt(i);
        if (code < 0x20 || code === 0x2028 || code === 0x2029) {
          out += padHex4(code);
        } else {
          out += ch;
        }
      }
    }

    return out + "\"";
  }

  function stringifyValue(value, ancestors) {
    var type = typeof value;
    var i;
    var key;
    var parts;
    var item;
    var seen = ancestors || [];

    if (value === null || type === "undefined") {
      return "null";
    }

    if (type === "boolean") {
      return value ? "true" : "false";
    }

    if (type === "number") {
      return isFinite(value) ? String(value) : "null";
    }

    if (type === "string") {
      return quoteString(value);
    }

    if (type === "object") {
      for (i = 0; i < seen.length; i++) {
        if (seen[i] === value) {
          throw new Error("Cannot stringify circular structure.");
        }
      }

      if (typeof value.toJSON === "function") {
        seen.push(value);
        try {
          return stringifyValue(value.toJSON(), seen);
        } finally {
          seen.pop();
        }
      }

      seen.push(value);
      try {
        if (isArray(value)) {
          parts = [];
          for (i = 0; i < value.length; i++) {
            item = value[i];
            if (typeof item === "undefined" || typeof item === "function") {
              parts.push("null");
            } else {
              parts.push(stringifyValue(item, seen));
            }
          }
          return "[" + parts.join(",") + "]";
        }

        parts = [];
        for (key in value) {
          if (hasOwn(value, key)) {
            item = value[key];
            if (typeof item !== "undefined" && typeof item !== "function") {
              parts.push(quoteString(String(key)) + ":" + stringifyValue(item, seen));
            }
          }
        }
        return "{" + parts.join(",") + "}";
      } finally {
        seen.pop();
      }
    }

    return "null";
  }

  // Maximum allowed container nesting depth for parseJson() to prevent stack overflows.
  var MAX_PARSE_DEPTH = 64;

  function parseJson(source) {
    if (typeof source !== "string") {
      throw new Error("JSON input must be a string.");
    }

    var text = source;
    var at = 0;
    var ch = text.charAt(0);
    var depth = 0;

    function fail(msg) {
      throw new Error("Invalid JSON at position " + at + ": " + msg);
    }

    function next(expected) {
      if (expected && ch !== expected) {
        fail("expected '" + expected + "'");
      }
      at += 1;
      ch = at < text.length ? text.charAt(at) : "";
      return ch;
    }

    function skipWhitespace() {
      while (ch && (ch === " " || ch === "\t" || ch === "\n" || ch === "\r")) {
        next();
      }
    }

    function parseString() {
      var result = "";
      var hex;
      var i;
      var code;

      next("\"");
      while (ch) {
        if (ch === "\"") {
          next();
          return result;
        }
        if (ch === "\\") {
          next();
          if (ch === "\"") {
            result += "\"";
          } else if (ch === "\\") {
            result += "\\";
          } else if (ch === "/") {
            result += "/";
          } else if (ch === "b") {
            result += "\b";
          } else if (ch === "f") {
            result += "\f";
          } else if (ch === "n") {
            result += "\n";
          } else if (ch === "r") {
            result += "\r";
          } else if (ch === "t") {
            result += "\t";
          } else if (ch === "u") {
            hex = "";
            for (i = 0; i < 4; i++) {
              next();
              if (!ch) {
                fail("incomplete unicode escape");
              }
              hex += ch;
            }
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
              fail("invalid unicode escape");
            }
            code = parseInt(hex, 16);
            result += String.fromCharCode(code);
          } else {
            fail("invalid escape character");
          }
          next();
        } else {
          if (ch.charCodeAt(0) < 0x20) {
            fail("unescaped control character in string");
          }
          result += ch;
          next();
        }
      }

      fail("unterminated string");
      return result;
    }

    function parseNumber() {
      var numStr = "";

      if (ch === "-") {
        numStr = "-";
        next();
      }

      if (ch === "0") {
        numStr += ch;
        next();
      } else if (ch >= "1" && ch <= "9") {
        while (ch >= "0" && ch <= "9") {
          numStr += ch;
          next();
        }
      } else {
        fail("invalid number");
      }

      if (ch === ".") {
        numStr += ".";
        next();
        if (!(ch >= "0" && ch <= "9")) {
          fail("invalid fractional number");
        }
        while (ch >= "0" && ch <= "9") {
          numStr += ch;
          next();
        }
      }

      if (ch === "e" || ch === "E") {
        numStr += ch;
        next();
        if (ch === "+" || ch === "-") {
          numStr += ch;
          next();
        }
        if (!(ch >= "0" && ch <= "9")) {
          fail("invalid exponent");
        }
        while (ch >= "0" && ch <= "9") {
          numStr += ch;
          next();
        }
      }

      var value = Number(numStr);
      if (!isFinite(value)) {
        fail("number out of range");
      }
      return value;
    }

    function parseWord() {
      if (ch === "t") {
        next("t");
        next("r");
        next("u");
        next("e");
        return true;
      }
      if (ch === "f") {
        next("f");
        next("a");
        next("l");
        next("s");
        next("e");
        return false;
      }
      if (ch === "n") {
        next("n");
        next("u");
        next("l");
        next("l");
        return null;
      }
      fail("unexpected token");
      return null;
    }

    var parseValue;

    function enterContainer() {
      depth += 1;
      if (depth > MAX_PARSE_DEPTH) {
        fail("maximum nesting depth (" + MAX_PARSE_DEPTH + ") exceeded");
      }
    }

    function leaveContainer() {
      depth -= 1;
    }

    function parseArray() {
      var arr = [];
      enterContainer();
      next("[");
      skipWhitespace();
      if (ch === "]") {
        next();
        leaveContainer();
        return arr;
      }
      while (ch) {
        arr.push(parseValue());
        skipWhitespace();
        if (ch === "]") {
          next();
          leaveContainer();
          return arr;
        }
        next(",");
        skipWhitespace();
      }
      fail("unterminated array");
      return arr;
    }

    function parseObject() {
      var obj = {};
      var key;
      enterContainer();
      next("{");
      skipWhitespace();
      if (ch === "}") {
        next();
        leaveContainer();
        return obj;
      }
      while (ch) {
        if (ch !== "\"") {
          fail("object key must be a string");
        }
        key = parseString();
        skipWhitespace();
        next(":");
        obj[key] = parseValue();
        skipWhitespace();
        if (ch === "}") {
          next();
          leaveContainer();
          return obj;
        }
        next(",");
        skipWhitespace();
      }
      fail("unterminated object");
      return obj;
    }

    parseValue = function () {
      skipWhitespace();
      if (ch === "{") {
        return parseObject();
      }
      if (ch === "[") {
        return parseArray();
      }
      if (ch === "\"") {
        return parseString();
      }
      if (ch === "-" || (ch >= "0" && ch <= "9")) {
        return parseNumber();
      }
      return parseWord();
    };

    var output = parseValue();
    skipWhitespace();
    if (ch) {
      fail("unexpected trailing characters");
    }
    return output;
  }

  host.JSON = {
    parse: parseJson,
    stringify: stringifyValue
  };
})($.global);
