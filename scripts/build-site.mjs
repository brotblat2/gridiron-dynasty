import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const assets = {};
const dist = new URL('dist/', root);
for (const file of await readdir(dist)) {
  if (!/\.(html|js|css)$/.test(file)) continue;
  assets['/' + file] = await readFile(new URL(file, dist), 'utf8');
}
for (const file of await readdir(new URL('media/', dist))) {
  if (file.endsWith('.webp')) assets['/media/' + file] = await readFile(new URL('media/' + file, dist), 'base64');
}
const runtime = (await Promise.all(['site', 'multiplayer'].map(name =>
  readFile(new URL('worker/' + name + '.js', root), 'utf8'),
))).join('\n');
await mkdir(new URL('server/', dist), { recursive: true });
await writeFile(new URL('server/index.js', dist), runtime + '\nconst assets = ' + JSON.stringify(assets)
  + ';\nexport default { fetch(request, env, context) { return serveSite(request, assets, context, env); } };\n');

const metadata = new URL('.openai/', dist);
await mkdir(metadata, { recursive: true });
await Promise.all([
  cp(new URL('.openai/hosting.json', root), new URL('hosting.json', metadata)),
  cp(new URL('drizzle/', root), new URL('drizzle/', metadata), { recursive: true }),
]);
