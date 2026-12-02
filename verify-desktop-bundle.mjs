import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const outputDir = path.resolve('dist-desktop');
const manifestPath = path.join(outputDir, '.vite', 'manifest.json');

let manifest;
try {
  manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
} catch (error) {
  console.error('Desktop Vite manifest is missing. Run npm run build:desktop first.');
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const moduleIds = Object.keys(manifest);
const forbiddenModule = /(^|[/\\])(?:src[/\\]lib[/\\]firebase(?:\.|[/\\])|node_modules[/\\](?:firebase|@firebase)(?:[/\\]|$))/i;
const included = moduleIds.filter(id => forbiddenModule.test(id));

if (included.length) {
  console.error('Desktop manifest unexpectedly includes Firebase modules:');
  for (const id of included) console.error(` - ${id}`);
  process.exit(1);
}

const forbiddenRuntime = /firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseio\.com|firebaseapp\.com|@firebase\//i;
const assets = [];

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(fullPath);
    else if (/\.(?:js|mjs|css|html)$/i.test(entry.name)) assets.push(fullPath);
  }
}

await collect(outputDir);
const runtimeMatches = [];
for (const file of assets) {
  const content = await readFile(file, 'utf8');
  if (forbiddenRuntime.test(content)) runtimeMatches.push(path.relative(outputDir, file));
}

if (runtimeMatches.length) {
  console.error('Desktop output contains known Firebase/cloud runtime markers:');
  for (const file of runtimeMatches) console.error(` - ${file}`);
  process.exit(1);
}

console.log(`Desktop dependency audit passed: ${moduleIds.length} manifest modules and ${assets.length} runtime assets contain no known Firebase module or endpoint markers.`);
