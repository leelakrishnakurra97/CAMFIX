const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function walkJs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJs(fullPath, out);
    } else if (entry.name.endsWith('.js')) {
      out.push(fullPath);
    }
  }
  return out;
}

const targets = [
  ...walkJs('backend/src'),
  ...walkJs('backend/database'),
  ...walkJs('backend/tests'),
  ...walkJs('frontend/src')
];

let failed = 0;
for (const file of targets) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed += 1;
    console.error(`SYNTAX ERROR in ${file}:\n${err.stderr.toString()}`);
  }
}

if (failed > 0) {
  console.error(`${failed} file(s) failed syntax check.`);
  process.exit(1);
}
console.log(`Syntax check passed for ${targets.length} JS files.`);
