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

export const HELP = `Usage: power-platform-swagger-validator [options] <apiDefinition.swagger.json>...
       power-platform-swagger-validator mcp

Checks Power Platform custom connector files against the rules Microsoft names
for its own validator. Nothing is sent anywhere. Use - to read standard input.

Options:
  --ignore <rule>  leave a rule out; can be given more than once
  --strict         warnings count as well
  --json           print the findings as JSON
  --rules          list all of Microsoft's rules, and why some are not checked
  -h, --help       show this text
  -v, --version    show the version

"power-platform-swagger-validator mcp" starts an MCP server on standard input and output.

Exit codes: 0 no errors, 1 errors found (with --strict also warnings), 2 could not run.
`;

/** Runs the command and returns its exit code. */
export async function run(_args: string[], _around: Surroundings): Promise<number> {
  throw new Error('Not written yet.');
}
