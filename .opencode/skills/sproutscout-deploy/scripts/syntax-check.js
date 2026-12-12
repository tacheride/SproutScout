// Syntax-check the inline <script> blocks of public/garden-planner.html.
// `node` is not installed locally — run inside a container:
//
//   docker run --rm -v "${PWD}:/work" \
//     -v ".opencode/skills/sproutscout-deploy/scripts:/skill:ro" \
//     node:20-alpine node /skill/syntax-check.js
//
// Usage: node /skill/syntax-check.js [path-to-html]   (default: /work/public/garden-planner.html)

const fs = require('fs');

const htmlPath = process.argv[2] || '/work/public/garden-planner.html';
const html = fs.readFileSync(htmlPath, 'utf8');

const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
console.log('Inline script blocks: ' + blocks.length);

let ok = true;
blocks.forEach((m, i) => {
  try {
    // eslint-disable-next-line no-new-func
    new Function(m[1]);
    console.log('Block ' + (i + 1) + ' (' + m[1].length + ' chars): SYNTAX OK');
  } catch (e) {
    console.log('Block ' + (i + 1) + ': SYNTAX ERROR: ' + e.message);
    ok = false;
  }
});

console.log(ok ? 'ALL SYNTAX OK' : 'SYNTAX ERRORS FOUND');
process.exit(ok ? 0 : 1);