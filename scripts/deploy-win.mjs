import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");

const EXTENSION_DIR_NAME = "com.motionsuite.extension";
const SOURCE_DIR = path.resolve(
  PROJECT_ROOT,
  "build",
  "cep",
  EXTENSION_DIR_NAME,
);

const REQUIRED_FILES = [
  "CSXS/manifest.xml",
  "index.html",
  "vendor/CSInterface.js",
  "assets/app.js",
  "assets/style.css",
  "jsx/host.jsx",
];

function verifyExtensionDir(dirPath, label) {
  if (!fs.existsSync(dirPath)) {
    throw new Error(`${label} directory does not exist: ${dirPath}`);
  }

  for (const relPath of REQUIRED_FILES) {
    const absPath = path.resolve(dirPath, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`${label} is missing required file: ${relPath}`);
    }
    const stat = fs.statSync(absPath);
    if (stat.size <= 0) {
      throw new Error(`${label} file is empty: ${relPath}`);
    }
  }

  const manifest = fs.readFileSync(
    path.resolve(dirPath, "CSXS/manifest.xml"),
    "utf8",
  );
  if (!manifest.includes("<MainPath>./index.html</MainPath>")) {
    throw new Error(
      `${label} manifest.xml is missing <MainPath>./index.html</MainPath>.`,
    );
  }
  if (!manifest.includes("<ScriptPath>./jsx/host.jsx</ScriptPath>")) {
    throw new Error(
      `${label} manifest.xml is missing <ScriptPath>./jsx/host.jsx</ScriptPath>.`,
    );
  }
}

function listFilesRecursive(dirPath, base = dirPath) {
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, base));
    } else if (entry.isFile()) {
      results.push(path.relative(base, full));
    }
  }
  return results.sort();
}

function deployWin() {
  const appData = process.env.APPDATA;
  if (!appData || appData.trim().length === 0) {
    throw new Error(
      "APPDATA environment variable is not set; cannot determine CEP user extensions path.",
    );
  }

  verifyExtensionDir(SOURCE_DIR, "Assembled source");

  const extensionsRoot = path.resolve(appData, "Adobe", "CEP", "extensions");
  const destDir = path.resolve(extensionsRoot, EXTENSION_DIR_NAME);

  // Safety guard: ensure destination basename is strictly the Motion Suite bundle id.
  if (path.basename(destDir) !== EXTENSION_DIR_NAME) {
    throw new Error(`Unsafe destination path resolved: ${destDir}`);
  }

  fs.mkdirSync(extensionsRoot, { recursive: true });

  // Replace only the Motion Suite extension folder; leave all other extensions untouched.
  if (fs.existsSync(destDir)) {
    fs.rmSync(destDir, { recursive: true, force: true });
  }

  fs.cpSync(SOURCE_DIR, destDir, { recursive: true });

  verifyExtensionDir(destDir, "Deployed destination");

  const deployedFiles = listFilesRecursive(destDir);
  console.log(`Deployed Motion Suite to: ${destDir}`);
  console.log(`Deployed files (${deployedFiles.length}):`);
  for (const rel of deployedFiles) {
    console.log(`  - ${rel}`);
  }
}

try {
  deployWin();
} catch (err) {
  console.error(`[deploy-win] ERROR: ${err.message}`);
  process.exit(1);
}
