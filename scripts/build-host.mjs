import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");

const SOURCE_FILES = [
  "src/host/lib/json2.js",
  "src/host/core/polyfills.js",
  "src/host/core/response.js",
  "src/host/core/context.js",
  "src/host/core/dispatcher.js",
  "src/host/core/easing.js",
  "src/host/core/quickTools.js",
  "src/host/commands/system.js",
  "src/host/commands/diagnostics.js",
  "src/host/commands/context.js",
  "src/host/commands/easing.js",
  "src/host/commands/quickTools.js",
  "src/host/entry.js",
];

const OUTPUT_REL_PATH = "cep/jsx/host.jsx";
const OUTPUT_PATH = path.resolve(PROJECT_ROOT, OUTPUT_REL_PATH);

/**
 * Strips JavaScript comments (// and /* *\/) and string literals ("..." and '...')
 * so lexical ES3 checks do not false-positive on text inside comments or strings.
 *
 * Limitation: This is a lightweight lexical scanner, not a full ECMAScript AST
 * parser (and does not parse regex literals with full grammar context). It
 * complements ESLint's `ecmaVersion: 3` check (`npm run lint:host`), and does
 * not prove Adobe After Effects runtime compatibility.
 */
function stripCommentsAndStrings(source) {
  let out = "";
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : "";

    // Single-line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") {
        i += 1;
      }
      out += "\n";
      continue;
    }

    // Multi-line comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") {
          out += "\n";
        }
        i += 1;
      }
      i += 2;
      continue;
    }

    // Double-quoted or single-quoted string literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (source[i] === "\\") {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        if (source[i] === "\n") {
          out += "\n";
        }
        i += 1;
      }
      out += '""';
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

const FORBIDDEN_PATTERNS = [
  { label: "`let` declaration", regex: /\blet\b/ },
  { label: "`const` declaration", regex: /\bconst\b/ },
  { label: "`class` declaration", regex: /\bclass\b/ },
  { label: "arrow function (`=>`)", regex: /=>/ },
  { label: "template literal (`` ` ``)", regex: /`/ },
  { label: "`import` statement", regex: /\bimport\b/ },
  { label: "`export` statement", regex: /\bexport\b/ },
  { label: "`async` keyword", regex: /\basync\b/ },
  { label: "`await` keyword", regex: /\bawait\b/ },
  { label: "spread/rest syntax (`...`)", regex: /\.\.\./ },
  { label: "optional chaining (`?.`)", regex: /\?\./ },
  { label: "nullish coalescing (`??`)", regex: /\?\?/ },
  { label: "CommonJS `require()` call", regex: /\brequire\s*\(/ },
  { label: "CommonJS `module.exports`", regex: /\bmodule\s*\.\s*exports\b/ },
];

function checkEs3Compatibility(code, relPath) {
  const stripped = stripCommentsAndStrings(code);
  const violations = [];

  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.regex.test(stripped)) {
      violations.push(`${relPath}: disallowed ES3 pattern detected — ${rule.label}`);
    }
  }

  return violations;
}

function buildHost() {
  const chunks = [
    "/* Motion Suite — Bundled ExtendScript Host (ES3) */",
    "/* Generated deterministically by scripts/build-host.mjs. Do not edit directly. */",
    "",
  ];

  const allViolations = [];

  for (const relPath of SOURCE_FILES) {
    const absPath = path.resolve(PROJECT_ROOT, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Required host source file is missing: ${relPath} (${absPath})`);
    }

    let content;
    try {
      content = fs.readFileSync(absPath, "utf8");
    } catch (err) {
      throw new Error(`Failed to read host source file ${relPath}: ${err.message}`);
    }

    allViolations.push(...checkEs3Compatibility(content, relPath));

    const trimmedEnd = content.endsWith("\n") ? content : `${content}\n`;
    chunks.push(`/* ===== BEGIN: ${relPath} ===== */`);
    chunks.push(trimmedEnd.slice(0, -1));
    chunks.push(`/* ===== END: ${relPath} ===== */`);
    chunks.push("");
  }

  if (allViolations.length > 0) {
    throw new Error(
      `Static ES3 check failed:\n${allViolations.map((v) => `  - ${v}`).join("\n")}`,
    );
  }

  const output = chunks.join("\n");

  const outputDir = path.dirname(OUTPUT_PATH);
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, output, "utf8");

  verifyOutput(OUTPUT_PATH);
}

function verifyOutput(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Output file was not created: ${filePath}`);
  }

  const stat = fs.statSync(filePath);
  if (stat.size <= 0) {
    throw new Error(`Output file is empty: ${filePath}`);
  }

  const written = fs.readFileSync(filePath, "utf8");

  let lastIndex = -1;
  for (const relPath of SOURCE_FILES) {
    const beginMarker = `/* ===== BEGIN: ${relPath} ===== */`;
    const endMarker = `/* ===== END: ${relPath} ===== */`;

    const firstBegin = written.indexOf(beginMarker);
    if (firstBegin === -1) {
      throw new Error(`Missing BEGIN marker for ${relPath}`);
    }
    if (written.indexOf(beginMarker, firstBegin + 1) !== -1) {
      throw new Error(`Duplicate BEGIN marker for ${relPath}`);
    }
    if (firstBegin < lastIndex) {
      throw new Error(`Source marker out of order for ${relPath}`);
    }

    const firstEnd = written.indexOf(endMarker);
    if (firstEnd === -1 || firstEnd < firstBegin) {
      throw new Error(`Missing or misplaced END marker for ${relPath}`);
    }
    if (written.indexOf(endMarker, firstEnd + 1) !== -1) {
      throw new Error(`Duplicate END marker for ${relPath}`);
    }

    lastIndex = firstEnd;
  }

  for (const requiredSymbol of [
    "MotionSuite_dispatch",
    "system.getInfo",
    "diagnostics.getInfo",
    "context.getSnapshot",
    "easing.getSelection",
    "easing.applyEase",
    "easing.applyInterpolation",
    "quickTools.createLayer",
    "quickTools.createComp",
    "quickTools.mirror",
    "quickTools.freezeFrame",
    "quickTools.applyEffect",
    "quickTools.align",
  ]) {
    if (!written.includes(requiredSymbol)) {
      throw new Error(`Expected symbol missing from output: ${requiredSymbol}`);
    }
  }

  console.log(`Built ${OUTPUT_REL_PATH} (${stat.size} bytes)`);
  console.log(`Verified ${SOURCE_FILES.length} source sections in exact order.`);
}

try {
  buildHost();
} catch (err) {
  console.error(`[build-host] ERROR: ${err.message}`);
  process.exit(1);
}
