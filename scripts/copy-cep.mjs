import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");

const OUT_DIR = path.resolve(
  PROJECT_ROOT,
  "build",
  "cep",
  "com.motionsuite.extension",
);

const REQUIRED_SOURCES = [
  { src: "cep/CSXS/manifest.xml", dest: "CSXS/manifest.xml" },
  { src: "cep/.debug", dest: ".debug" },
  { src: "cep/vendor/CSInterface.js", dest: "vendor/CSInterface.js" },
  { src: "cep/jsx/host.jsx", dest: "jsx/host.jsx" },
  { src: "dist/index.html", dest: null },
  { src: "dist/assets/app.js", dest: "assets/app.js" },
  { src: "dist/assets/style.css", dest: "assets/style.css" },
];

const CS_INTERFACE_TAG = '<script defer src="./vendor/CSInterface.js"></script>';
const APP_SCRIPT_TAG = '<script defer src="./assets/app.js"></script>';

function assertExists(absPath, label) {
  if (!fs.existsSync(absPath)) {
    throw new Error(`Required file is missing: ${label} (${absPath})`);
  }
}

function countOccurrences(haystack, needle) {
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) {
      break;
    }
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

function transformHtmlForCep(sourceHtml) {
  const appCount = countOccurrences(sourceHtml, APP_SCRIPT_TAG);
  if (appCount !== 1) {
    throw new Error(
      `Expected exactly 1 "${APP_SCRIPT_TAG}" in dist/index.html, found ${appCount}.`,
    );
  }

  if (sourceHtml.includes("CSInterface.js")) {
    throw new Error(
      "Source dist/index.html already references CSInterface.js; refusing to duplicate.",
    );
  }

  const transformed = sourceHtml.replace(
    APP_SCRIPT_TAG,
    `${CS_INTERFACE_TAG}\n    ${APP_SCRIPT_TAG}`,
  );

  const csCount = countOccurrences(transformed, "CSInterface.js");
  if (csCount !== 1) {
    throw new Error(
      `Expected exactly 1 CSInterface.js reference in assembled index.html, found ${csCount}.`,
    );
  }

  const csPos = transformed.indexOf(CS_INTERFACE_TAG);
  const appPos = transformed.indexOf(APP_SCRIPT_TAG);
  if (csPos === -1 || appPos === -1 || csPos >= appPos) {
    throw new Error(
      "CSInterface.js script tag must appear strictly before app.js.",
    );
  }

  if (/\btype=["']module["']/i.test(transformed)) {
    throw new Error(
      'Assembled index.html must not contain type="module".',
    );
  }

  if (/\bcrossorigin\b/i.test(transformed)) {
    throw new Error(
      "Assembled index.html must not contain crossorigin attributes.",
    );
  }

  return transformed;
}

function verifyAssembledOutput() {
  const expectedFiles = [
    "CSXS/manifest.xml",
    ".debug",
    "index.html",
    "assets/app.js",
    "assets/style.css",
    "vendor/CSInterface.js",
    "jsx/host.jsx",
  ];

  for (const relPath of expectedFiles) {
    const absPath = path.resolve(OUT_DIR, relPath);
    assertExists(absPath, `output ${relPath}`);
    const stat = fs.statSync(absPath);
    if (stat.size <= 0) {
      throw new Error(`Assembled output file is empty: ${relPath}`);
    }
  }

  const manifest = fs.readFileSync(
    path.resolve(OUT_DIR, "CSXS/manifest.xml"),
    "utf8",
  );
  if (!manifest.includes("<MainPath>./index.html</MainPath>")) {
    throw new Error(
      "manifest.xml is missing expected <MainPath>./index.html</MainPath>.",
    );
  }
  if (!manifest.includes("<ScriptPath>./jsx/host.jsx</ScriptPath>")) {
    throw new Error(
      "manifest.xml is missing expected <ScriptPath>./jsx/host.jsx</ScriptPath>.",
    );
  }

  const hostJsx = fs.readFileSync(path.resolve(OUT_DIR, "jsx/host.jsx"), "utf8");
  if (!hostJsx.includes("MotionSuite_dispatch")) {
    throw new Error("Assembled jsx/host.jsx is missing MotionSuite_dispatch.");
  }

  const html = fs.readFileSync(path.resolve(OUT_DIR, "index.html"), "utf8");
  const csIdx = html.indexOf("./vendor/CSInterface.js");
  const appIdx = html.indexOf("./assets/app.js");
  if (csIdx === -1 || appIdx === -1 || csIdx >= appIdx) {
    throw new Error("index.html script ordering verification failed.");
  }
  if (!html.includes("./assets/style.css")) {
    throw new Error("index.html is missing ./assets/style.css.");
  }
}

function copyCep() {
  for (const entry of REQUIRED_SOURCES) {
    assertExists(path.resolve(PROJECT_ROOT, entry.src), entry.src);
  }

  // Recreate output directory cleanly on every run.
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Copy dist/assets/ directory recursively.
  fs.cpSync(
    path.resolve(PROJECT_ROOT, "dist", "assets"),
    path.resolve(OUT_DIR, "assets"),
    { recursive: true },
  );

  // Copy individual required CEP / host files.
  for (const entry of REQUIRED_SOURCES) {
    if (!entry.dest || entry.dest.startsWith("assets/")) {
      continue;
    }
    const srcPath = path.resolve(PROJECT_ROOT, entry.src);
    const destPath = path.resolve(OUT_DIR, entry.dest);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.copyFileSync(srcPath, destPath);
  }

  // Read dist/index.html without modifying it, inject CSInterface.js, write output.
  const sourceHtml = fs.readFileSync(
    path.resolve(PROJECT_ROOT, "dist", "index.html"),
    "utf8",
  );
  const cepHtml = transformHtmlForCep(sourceHtml);
  fs.writeFileSync(path.resolve(OUT_DIR, "index.html"), cepHtml, "utf8");

  verifyAssembledOutput();
  console.log(
    `Assembled CEP extension at ${path.relative(PROJECT_ROOT, OUT_DIR)}`,
  );
}

try {
  copyCep();
} catch (err) {
  console.error(`[copy-cep] ERROR: ${err.message}`);
  process.exit(1);
}
