import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { localServer } from '../tests/local-server.mjs';
function run(file, env) {
  console.log('Checking', file);
  const result = spawnSync(process.execPath, [file], {
    env: { ...process.env, ...env },
    stdio: 'inherit',
    timeout: 180000,
  });
  if (result.status !== 0) throw result.error || Error(file + ' failed');
}
if (process.argv.includes('--syntax')) {
  for (const folder of ['.', 'public', 'public/quote', 'public/quote/actions', 'tests', 'scripts']) {
    for (const name of readdirSync(folder).filter((n) => n.endsWith('.mjs'))) {
      if (spawnSync(process.execPath, ['--check', folder + '/' + name], { stdio: 'inherit' }).status !== 0)
        throw Error(name);
    }
  }
} else {
  const server = await localServer();
  try {
    for (const name of [
      'focus-flow-v298.test.mjs',
      'scoped-edit-floor-v2932.test.mjs',
      'archive-browser.mjs',
      'photo-browser.mjs',
      'inventory-guidance-v2942.test.mjs',
      'inventory-zero-touch-v2942.test.mjs',
      'storage-schedule-v2941.test.mjs',
      'route-return-top-v2935.test.mjs',
    ]) {
      run('tests/' + name, { DEMO_URL: server.base });
    }
  } finally {
    await server.close();
  }
}
