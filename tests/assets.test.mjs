import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { localServer } from './local-server.mjs';

test('the demo serves every public module and stylesheet with a browser-compatible content type', async (t) => {
  const { base, close } = await localServer();
  t.after(close);
  const files = await readdir(new URL('../public/', import.meta.url), { recursive: true });
  const types = { mjs: 'text/javascript', css: 'text/css' };
  for (const file of files) {
    const type = types[file.split('.').at(-1)];
    if (!type) continue;
    const response = await fetch(new URL(file.replaceAll('\\', '/'), base));
    assert.equal(response.status, 200, file);
    assert.equal(response.headers.get('content-type').split(';')[0], type, file);
    assert.ok((await response.text()).trim(), file);
  }
  for (const path of ['/quote/missing.mjs', '/styles/missing.css', '/worker.mjs', '/tests/fixture.mjs']) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
});
