import { parseArgs } from 'node:util';
import { check } from './core/check.ts';

/** What the command needs from the outside, so that tests can stand in for the process. */
export interface Surroundings {
  version: string;
  /** Reads a file, or standard input for `-`. */
  read(path: string): Promise<string>;
  out(text: string): void;
  err(text: string): void;
  /** Answers MCP messages on standard input until it closes. */
  serve(): Promise<void>;
}

export const HELP = `Usage: power-platform-swagger-validator [options] <file>...
       power-platform-swagger-validator mcp

Checks files. Use - to read standard input.

Options:
  --json         print the findings as JSON
  -h, --help     show this text
  -v, --version  show the version

"power-platform-swagger-validator mcp" starts an MCP server on standard input and output.

Exit codes: 0 nothing found, 1 something found, 2 could not run.
`;

const options = {
  json: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
  version: { type: 'boolean', short: 'v', default: false },
} as const;

/** Runs the command and returns its exit code. */
export async function run(args: string[], around: Surroundings): Promise<number> {
  try {
    const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
    if (values.help) {
      around.out(HELP);
      return 0;
    }
    if (values.version) {
      around.out(`${around.version}\n`);
      return 0;
    }
    if (positionals.length === 0) {
      around.err(HELP);
      return 2;
    }
    if (positionals.length === 1 && positionals[0] === 'mcp') {
      await around.serve();
      return 0;
    }
    return await checkFiles(positionals, values.json, around);
  } catch (error) {
    around.err(`power-platform-swagger-validator: ${messageOf(error)}\n`);
    return 2;
  }
}

async function checkFiles(paths: string[], json: boolean, around: Surroundings) {
  const results = [];
  for (const path of paths) results.push({ path, findings: check(await around.read(path)) });
  if (json) {
    around.out(`${JSON.stringify(results, undefined, 2)}\n`);
  } else {
    for (const { path, findings } of results) {
      for (const { line, column, message } of findings) {
        around.out(`${path}:${line}:${column}: ${message}\n`);
      }
    }
  }
  return results.some(({ findings }) => findings.length > 0) ? 1 : 0;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
