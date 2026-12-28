const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const targets = [
  'server.js',
  ...fs.readdirSync('backend/config').map((f) => path.join('backend/config', f)),
  ...fs.readdirSync('backend/database').filter((f) => f.endsWith('.js')).map((f) => path.join('backend/database', f)),
  ...fs.readdirSync('backend/middleware').map((f) => path.join('backend/middleware', f)),
  ...fs.readdirSync('backend/routes').map((f) => path.join('backend/routes', f)),
  ...fs.readdirSync('backend/utils').map((f) => path.join('backend/utils', f)),
  ...fs.readdirSync('public/js').map((f) => path.join('public/js', f))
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
