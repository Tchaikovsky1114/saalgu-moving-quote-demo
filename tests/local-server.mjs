import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export async function localServer(existingDir) {
  const dir = existingDir ?? (await mkdtemp(path.join(tmpdir(), 'saalgu-check-')));
  const admin = randomUUID();
  const proc = spawn(process.execPath, ['server.mjs'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1', DATA_DIR: dir, ARCHIVE_ADMIN_KEY: admin },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  async function stop() {
    if (proc.exitCode === null && proc.signalCode === null) {
      const done = once(proc, 'exit');
      proc.kill();
      await done;
    }
  }
  async function close() {
    await stop();
    if (!existingDir) await rm(dir, { recursive: true, force: true });
  }
  try {
    const [data] = await once(proc.stdout, 'data', { signal: AbortSignal.timeout(8000) });
    const port = String(data).match(/listening on 127\.0\.0\.1:(\d+)/)[1];
    return { base: 'http://127.0.0.1:' + port, dir, admin, stop, close };
  } catch (e) {
    await close();
    throw e;
  }
}
