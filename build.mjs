#!/usr/bin/env node
// Points the site at its Convex deployment. After this, site/ can be hosted anywhere.
// For the live site: npx convex deploy --cmd 'npm run build'
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
const at = f => new URL(f, import.meta.url);
const env = existsSync(at('.env.local')) ? readFileSync(at('.env.local'), 'utf8') : '';
const url = process.env.CONVEX_URL ?? env.match(/^CONVEX_URL=["']?([^\s"']+)/m)?.[1];
if (!url) throw new Error('No CONVEX_URL yet. Run npx convex dev first.');
// Flopcast US project 858686. Public ingestion token, never a private key.
const analytics = 'phc_q32FiYEHmePxrGLK8JxvqcsPfvC2ibGdSm73Au49eeAX';
writeFileSync(at('site/config.js'), `const CONVEX_URL = ${JSON.stringify(url)};\nconst FLOPCAST_ANALYTICS = ${JSON.stringify(analytics)};\n`);
copyFileSync(at('node_modules/posthog-js/LICENSE'), at('site/ph-LICENSE.txt'));
copyFileSync(at('node_modules/posthog-js/dist/module.js'), at('site/ph-sdk.js'));
copyFileSync(at('node_modules/posthog-js/dist/posthog-recorder.js'), at('site/ph-recorder.js'));
copyFileSync(at('node_modules/convex/dist/browser.bundle.js'), at('site/convex.js'));
console.log('site/ uses', url);
