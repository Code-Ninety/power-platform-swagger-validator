import { execFileSync } from 'node:child_process';

/** Runs npm with the Node that runs this script; works on Windows without a shell. */
export function npm(args: string[], cwd = process.cwd()): string {
  const cli = process.env['npm_execpath'];
  if (cli === undefined) throw new Error('Start this script with "npm run".');
  return execFileSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
}
