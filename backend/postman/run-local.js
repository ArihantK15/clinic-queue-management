// Dependency-free replay of the Postman collection (emulates the small part of pm.* the collection uses).
// Usage: node postman/run-local.js [baseUrl] [collection.json]
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(dir, process.argv[3] || 'Clinic-Queue-API.postman_collection.json');
const collection = JSON.parse(fs.readFileSync(file, 'utf8'));
const vars = Object.fromEntries(collection.variable.map((v) => [v.key, v.value]));
if (process.argv[2]) vars.baseUrl = process.argv[2];

const fill = (s) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
let passed = 0;
let failed = 0;

async function run(item, folderName) {
  const { request, event = [] } = item;
  const script = (type) => event.find((e) => e.listen === type)?.script.exec.join('\n') ?? '';

  const pm = {
    collectionVariables: { set: (k, v) => (vars[k] = v), get: (k) => vars[k] },
  };
  // eslint-disable-next-line no-new-func
  if (script('prerequest')) new Function('pm', script('prerequest'))(pm);

  const headers = Object.fromEntries(request.header.map((h) => [h.key, h.value]));
  if (request.auth?.type === 'bearer') headers.Authorization = `Bearer ${fill(request.auth.bearer[0].value)}`;
  const res = await fetch(fill(request.url.raw), {
    method: request.method,
    headers,
    body: request.body ? fill(request.body.raw) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = null; }

  pm.response = { json: () => json, to: { have: { status: (n) => assert.equal(res.status, n, `got ${res.status}: ${text.slice(0, 200)}`) } } };
  pm.expect = (v) => ({ to: { eql: (x) => assert.deepEqual(v, x) } });
  const results = [];
  pm.test = (name, fn) => {
    try { fn(); results.push([true, name]); } catch (e) { results.push([false, `${name} -> ${e.message}`]); }
  };
  // eslint-disable-next-line no-new-func
  new Function('pm', script('test'))(pm);

  const ok = results.every(([p]) => p);
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${folderName} / ${item.name}`);
  for (const [p, msg] of results) if (!p) console.log(`        ${msg}`);
}

for (const folder of collection.item) for (const item of folder.item) await run(item, folder.name);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
