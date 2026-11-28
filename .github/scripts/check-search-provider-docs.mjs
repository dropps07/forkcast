// Checks that the search-provider docs match the code, so a PR cannot say
// one thing in .env.example and do another in getSearchProvider.
//
// This exists because of forkcast PR #4: its body said keyless Keenable is
// opt-in, while the code (and the tests) made it on by default. CI cannot
// read a PR body's prose, but it can read .env.example, so the rule is:
// the documented keyless default must match the code's actual default.
//
// What it checks, in order:
//   1. If there is no provider abstraction yet (no recipeSearch.ts), skip.
//      The check starts enforcing once the split lands.
//   2. Every search-provider env var the code reads (TAVILY_API_KEY,
//      KEENABLE_API_KEY, KEENABLE_KEYLESS) is mentioned in .env.example.
//   3. .env.example states the keyless default plainly, either "used by
//      default" or "opt-in" / KEENABLE_KEYLESS=true, and the code's actual
//      default (getSearchProvider with an empty env) agrees with it.
//
// Run after the backend build, because it imports the built
// getSearchProvider from backend/dist. Plain node, no dependencies.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const providerFile = join(root, 'backend', 'src', 'services', 'recipeSearch.ts');
const envExamplePath = join(root, 'backend', '.env.example');

function fail(message) {
  console.error(`search-provider docs check FAILED: ${message}`);
  process.exit(1);
}

if (!existsSync(providerFile)) {
  console.log('search-provider docs check: no provider abstraction yet, skipping.');
  process.exit(0);
}

const envExample = readFileSync(envExamplePath, 'utf8');
const providerSources = ['recipeSearch.ts', 'keenableService.ts', 'tavilyService.ts']
  .map((f) => join(root, 'backend', 'src', 'services', f))
  .filter((p) => existsSync(p))
  .map((p) => readFileSync(p, 'utf8'))
  .join('\n');

// 2. Every provider env var the code reads must be documented.
const varsInCode = new Set(providerSources.match(/\b(?:TAVILY|KEENABLE)_[A-Z_]+\b/g) ?? []);
for (const name of varsInCode) {
  if (!envExample.includes(name)) {
    fail(`.env.example does not mention ${name}, but the code reads it. Document it, including its default.`);
  }
}

// 3. The documented keyless default must match the code's actual default.
const documentedOn = /keyless[\s\S]{0,80}?by default/i.test(envExample);
const documentedOff = /opt[-\s]?in/i.test(envExample) || /KEENABLE_KEYLESS\s*=\s*true/i.test(envExample);
if (documentedOn === documentedOff) {
  fail(
    '.env.example must state the keyless default plainly: either "keyless endpoints are used by default" ' +
      'or opt-in with KEENABLE_KEYLESS=true. It currently says neither, or both.',
  );
}

const { getSearchProvider } = await import(join(root, 'backend', 'dist', 'services', 'recipeSearch.js'));
const actualDefault = getSearchProvider({});
const actualOn = actualDefault?.name === 'Keenable';

if (actualOn !== documentedOn) {
  fail(
    `keyless default mismatch: .env.example says keyless is ${documentedOn ? 'on by default' : 'opt-in'}, ` +
      `but getSearchProvider({}) returns ${actualDefault ? actualDefault.name : 'null'}. ` +
      'Change the code, the docs and the tests together so all three agree.',
  );
}

console.log(
  `search-provider docs check passed: keyless is ${actualOn ? 'on by default' : 'opt-in'}, docs and code agree.`,
);
