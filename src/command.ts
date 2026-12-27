import { parseArgs } from 'node:util';
import { check } from './core/check.ts';
import type { Finding } from './core/finding.ts';
import { RULES, type Rule } from './core/rules.ts';
import { visible } from './core/words.ts';

/** What the command needs from the outside, so that tests can stand in for the process. */
export interface Surroundings {
  version: string;
  /** Reads a file, or standard input for `-`. */
  read(path: string): Promise<string>;
  /** The page for the browser: one HTML file that needs no other. */
  page(): string;
  out(text: string): void;
  err(text: string): void;
  /** Answers MCP messages on standard input until it closes. */
  serve(): Promise<void>;
}

export const HELP = `Usage: power-platform-swagger-validator [options] <apiDefinition.swagger.json>...
       power-platform-swagger-validator --page > checker.html
       power-platform-swagger-validator mcp

Checks Power Platform custom connector files against the rules Microsoft names
for its own validator. Nothing is sent anywhere. Use - to read standard input.

Options:
  --ignore <rule>  leave a rule out; can be given more than once
  --strict         warnings count as well
  --json           print the findings as JSON
  --rules          list all of Microsoft's rules, and why some are not checked
  --page           write the checker as a page for the browser, one HTML file
  -h, --help       show this text
  -v, --version    show the version

"power-platform-swagger-validator mcp" starts an MCP server on standard input and output.

Exit codes: 0 no errors, 1 errors found (with --strict also warnings), 2 could not run.
`;

const NAME = 'power-platform-swagger-validator';

interface Flags {
  ignore: string[];
  strict: boolean;
  json: boolean;
  rules: boolean;
  page: boolean;
  help: boolean;
  version: boolean;
}

interface Checked {
  path: string;
  findings: Finding[];
}

/** Runs the command and returns its exit code. */
export async function run(args: string[], around: Surroundings): Promise<number> {
  try {
    if (args.length === 1 && args[0] === 'mcp') {
      await around.serve();
      return 0;
    }
    return await inspect(args, around);
  } catch (error) {
    around.err(`${NAME}: ${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
}

async function inspect(args: string[], around: Surroundings): Promise<number> {
  const { flags, paths } = readArguments(args);
  const answer = flags.help ? HELP : flags.version ? `${around.version}\n` : undefined;
  if (answer !== undefined || flags.rules) {
    around.out(answer ?? ruleList());
    return 0;
  }
  if (flags.page) {
    if (args.length > 1) throw new RangeError('--page stands alone.');
    around.out(around.page());
    return 0;
  }
  if (paths.length === 0) {
    around.err(HELP);
    return 2;
  }
  const { ignore } = flags;
  // A name that is no rule stops the run before anything is read.
  check('{}', { ignore });
  const checked: Checked[] = [];
  for (const path of paths) {
    checked.push({ path, findings: await inspectFile(path, ignore, around) });
  }
  around.out(flags.json ? `${JSON.stringify(checked, undefined, 2)}\n` : report(checked));
  const failing = checked.some(({ findings }) =>
    findings.some(({ level }) => flags.strict || level === 'error'),
  );
  return failing ? 1 : 0;
}

async function inspectFile(
  path: string,
  ignore: string[],
  around: Surroundings,
): Promise<Finding[]> {
  try {
    return check(await around.read(path), { ignore });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${visible(path)}: ${reason}`, { cause: error });
  }
}

function readArguments(args: string[]): { flags: Flags; paths: string[] } {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      ignore: { type: 'string', multiple: true, default: [] },
      strict: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      rules: { type: 'boolean', default: false },
      page: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });
  return { flags: values, paths: positionals };
}

function ruleList(): string {
  return RULES.map((rule: Rule) =>
    'notChecked' in rule
      ? `not checked  ${rule.name}: ${rule.notChecked}\n`
      : `${rule.level.padEnd(13)}${rule.name}\n`,
  ).join('');
}

function report(checked: readonly Checked[]): string {
  const lines: string[] = [];
  let errors = 0;
  let warnings = 0;
  for (const { path, findings } of checked) {
    for (const { line, column, level, rule, message, fix } of findings) {
      lines.push(
        `${visible(path)}:${line}:${column}: ${level} ${rule}: ${message}`,
        `  fix: ${fix}`,
      );
      if (level === 'error') errors += 1;
      else warnings += 1;
    }
  }
  const counted = RULES.filter((rule) => !('notChecked' in rule)).length;
  lines.push(
    `${count(errors, 'error')}, ${count(warnings, 'warning')} in ${count(checked.length, 'file')}. ` +
      `${counted} of Microsoft's ${RULES.length} rules are checked; --rules names the others.`,
  );
  return `${lines.join('\n')}\n`;
}

const count = (much: number, what: string) => `${much} ${what}${much === 1 ? '' : 's'}`;
