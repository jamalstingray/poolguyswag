/** Launch npm's Windows Node entry point directly. Never interpret batch text or task arguments. */
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';

export function* pathCandidates(name, env, platform) {
  const dirs = String(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean);
  const extensions = platform === 'win32' ? String(env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  for (const dir of dirs) {
    for (const extension of extensions) yield join(dir, name + extension);
  }
}

// Only accept npm's plain Node launcher with one static, relative script
// path and no extra flags. Local .bin shims use a parent directory.
export function npmScript(shim) {
  if (statSync(shim).size > 16 * 1024) return null;
  const text = readFileSync(shim, 'utf8').trimEnd();
  if (!/^[ \t]*SET "_prog=node"\r?$/im.test(text)) return null;
  const match = /& "%_prog%"[ \t]+"%dp0%\\([^"%:\r\n]+)" %\*$/i.exec(text);
  if (!match || /^[\\/]/.test(match[1])) return null;
  const script = resolve(dirname(shim), ...match[1].split('\\'));
  return statSync(script, { throwIfNoEntry: false })?.isFile() ? script : null;
}

export function spawnCli(command, args, options) {
  if (process.platform === 'win32' && !/[\\/:]/.test(command)) {
    const { env = process.env, cwd = process.cwd() } = options;
    for (const candidate of pathCandidates(command, env, 'win32')) {
      const file = resolve(cwd, candidate);
      try {
        if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
      } catch {
        continue; // As in which(), skip inaccessible PATH entries.
      }
      if (/\.cmd$/i.test(file)) {
        const script = npmScript(file);
        if (script) return spawn(process.execPath, [script, ...args], { ...options, shell: false });
      }
      break; // A native binary or an unsupported wrapper takes precedence.
    }
  }
  return spawn(command, args, options);
}
