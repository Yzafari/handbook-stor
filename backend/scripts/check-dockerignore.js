// Structural guard for the .dockerignore files. It runs as part of `npm run check`
// and protects two things: secrets and node_modules never enter a build context,
// and nothing a Dockerfile copies from the context is accidentally ignored.
//
// The matcher follows Docker's semantics: last matching pattern wins, "!" re-includes,
// a pattern with "/" is anchored to the context root, without "/" it matches a
// single path segment at any depth.
//
// Pass --sizes to also print the context size before/after (a proxy for build
// speed when no Docker daemon is available).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PACKAGES = ['backend', 'frontend', 'mobile', 'datacenter'];
const REQUIRED_PATTERNS = ['node_modules', '.env', '.env.*', '!.env.example', '.git'];
const REPORT_SIZES = process.argv.includes('--sizes');

const globToRegExp = (glob) =>
  new RegExp(
    `^${glob
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '\u0000')
      .replace(/\*/g, '[^/]*')
      .replace(/\u0000/g, '.*')}$`,
  );

export function compilePatterns(text) {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
    .map(raw => {
      const negate = raw.startsWith('!');
      const body = negate ? raw.slice(1) : raw;
      return { negate, anchored: body.includes('/'), matcher: globToRegExp(body), raw };
    });
}

export function isIgnored(rules, relativePath) {
  let ignored = false;
  for (const rule of rules) {
    const target = rule.anchored ? relativePath : relativePath.split('/').pop();
    if (rule.matcher.test(target)) ignored = !rule.negate;
  }
  return ignored;
}

function collect(rules, directory, base, files = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    const relative = path.relative(base, full).split(path.sep).join('/');
    if (isIgnored(rules, relative)) continue;
    if (entry.isDirectory()) collect(rules, full, base, files);
    else if (entry.isFile()) files.push({ relative, size: fs.statSync(full).size });
  }
  return files;
}

function totalSize(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).reduce((sum, entry) => {
    const full = path.join(directory, entry.name);
    return sum + (entry.isDirectory() ? totalSize(full) : fs.statSync(full).size);
  }, 0);
}

/** Context COPY sources only: a COPY --from=<stage> reads an earlier build stage. */
function contextCopySources(dockerfileText) {
  const sources = [];
  for (const raw of dockerfileText.split('\n')) {
    const line = raw.trim();
    if (!/^COPY\s/i.test(line) || /--from=/.test(line)) continue;
    const parts = line.replace(/^COPY\s+/i, '').split(/\s+/).filter(part => !part.startsWith('--'));
    sources.push(...parts.slice(0, -1));
  }
  return sources;
}

const failures = [];
let checks = 0;
const check = (condition, message) => {
  checks += 1;
  if (!condition) failures.push(message);
};
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const sizes = [];

for (const pkg of PACKAGES) {
  const ignoreFile = path.join(repoRoot, pkg, '.dockerignore');
  check(fs.existsSync(ignoreFile), `${pkg}: .dockerignore is missing`);
  if (!fs.existsSync(ignoreFile)) continue;

  const rules = compilePatterns(fs.readFileSync(ignoreFile, 'utf8'));
  const patterns = rules.map(rule => rule.raw);
  for (const required of REQUIRED_PATTERNS) {
    check(patterns.includes(required), `${pkg}/.dockerignore: must contain "${required}"`);
  }

  const dockerfiles = fs.readdirSync(path.join(repoRoot, pkg)).filter(name => name.startsWith('Dockerfile'));
  for (const dockerfile of dockerfiles) {
    for (const source of contextCopySources(fs.readFileSync(path.join(repoRoot, pkg, dockerfile), 'utf8'))) {
      const normalized = source.replace(/^\.\//, '').replace(/\/$/, '');
      if (!normalized || normalized === '.') continue;
      if (!fs.existsSync(path.join(repoRoot, pkg, normalized))) continue;
      check(!isIgnored(rules, normalized), `${pkg}/${dockerfile}: COPY source "${source}" is excluded by .dockerignore`);
    }
  }

  const kept = collect(rules, path.join(repoRoot, pkg), path.join(repoRoot, pkg));
  check(!kept.some(file => file.relative.split('/').includes('node_modules')), `${pkg}: node_modules would still enter the build context`);
  check(!kept.some(file => file.relative === '.env' || (file.relative.startsWith('.env.') && file.relative !== '.env.example')), `${pkg}: a secret env file would still enter the build context`);

  if (REPORT_SIZES) {
    const packageRoot = path.join(repoRoot, pkg);
    sizes.push({ pkg, before: totalSize(packageRoot), after: kept.reduce((sum, file) => sum + file.size, 0), files: kept.length });
  }
}

if (REPORT_SIZES) {
  for (const entry of sizes) {
    const reduction = entry.before > 0 ? ` (${((1 - entry.after / entry.before) * 100).toFixed(1)}% smaller)` : '';
    console.log(`  ${entry.pkg.padEnd(11)} ${megabytes(entry.before).padStart(10)} -> ${megabytes(entry.after).padStart(9)}  ${entry.files} files${reduction}`);
  }
}

if (failures.length) {
  for (const failure of failures) process.stderr.write(`DOCKERIGNORE CHECK FAILED: ${failure}\n`);
  process.exit(1);
}
console.log(`Dockerignore check passed (${checks} invariants).`);
