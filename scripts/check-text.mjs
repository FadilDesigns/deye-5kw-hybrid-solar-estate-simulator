// Project rules a linter does not know: no em dashes anywhere, no type below 13 px, no emoji used as icons.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const files = execSync('git ls-files -co --exclude-standard', { encoding: 'utf8' })
  .split('\n')
  .filter((f) => /\.(ts|js|mjs|css|html|md|json)$/.test(f) && f !== 'package-lock.json' && existsSync(f));
const problems = [];
for (const file of files) {
  readFileSync(file, 'utf8').split('\n').forEach((line, k) => {
    const at = `${file}:${k + 1}`;
    if (/\u2014/.test(line)) problems.push(`${at} em dash`);
    if (file.startsWith('docs/')) return;
    if (/\p{Extended_Pictographic}/u.test(line)) problems.push(`${at} emoji`);
    for (const m of line.matchAll(/(?:font(?:-size)?|--t-\w+):[^;]*?(\d*\.?\d+)(px|rem)/g)) {
      const px = Number(m[1]) * (m[2] === 'rem' ? 16 : 1);
      if (file.endsWith('.css') && px < 13) problems.push(`${at} type at ${px} px`);
    }
  });
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Text rules: ${files.length} files clean.`);
