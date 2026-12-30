import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

/**
 * Real mouse and keyboard input from macOS (osinput.swift), for checks a DevTools event can't make. Compiled with swiftc on
 * first use into a cache in the temp folder, keyed by the source's hash. Needs Accessibility permission for the process that
 * runs it (the terminal): `await os.cmd('trusted')` says "yes" or "no".
 *   const os = await osinput(); await os.cmd('click 500 300'); os.close();
 */
export async function osinput() {
  if (process.platform !== 'darwin') throw new Error('osinput is macOS only');
  const swift = new URL('./osinput.swift', import.meta.url).pathname;
  const hash = createHash('sha1').update(readFileSync(swift)).digest('hex').slice(0, 10);
  const dir = join(tmpdir(), 'epoch-osinput');
  const bin = join(dir, `osinput-${hash}`);
  if (!existsSync(bin) || statSync(bin).size === 0) {
    mkdirSync(dir, { recursive: true });
    execFileSync('swiftc', ['-O', '-o', bin, swift], { stdio: 'pipe' });
  }
  const proc = spawn(bin, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '';
  const waiting = [];
  proc.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) { const line = buf.slice(0, i); buf = buf.slice(i + 1); waiting.shift()?.(line); }
  });
  /** One command; its one-line answer. */
  const cmd = (line) => new Promise((res, rej) => {
    waiting.push(res);
    proc.stdin.write(line + '\n');
    setTimeout(() => rej(new Error(`osinput: no answer to ${line}`)), 5000);
  });
  return { cmd, close: () => { try { proc.stdin.end(); proc.kill(); } catch { /* */ } } };
}
