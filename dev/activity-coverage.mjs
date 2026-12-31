// Only aggregate counts leave Convex. Use CONVEX_DEPLOYMENT to select the target.
import { execFileSync } from 'node:child_process';
const totals = {};
let cursor;
do {
  const { next, ...counts } = JSON.parse(execFileSync('node_modules/.bin/convex', [
    'run', 'activity:coverage', JSON.stringify({ cursor }),
  ], { encoding: 'utf8' }));
  for (const [key, count] of Object.entries(counts)) totals[key] = (totals[key] ?? 0) + count;
  cursor = next;
} while (cursor);
console.log(totals);
