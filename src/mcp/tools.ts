import { check, MAX_LENGTH } from '../core/check.ts';
import { RULES } from '../core/rules.ts';
import { type Tool, ToolInputError } from './server.ts';

const CHECKED = RULES.filter((rule) => !('notChecked' in rule)).length;

/** One tool, `check_connector`: SPEC.md, "MCP". */
export const tools: readonly Tool[] = [
  {
    name: 'check_connector',
    title: 'Check a Power Platform custom connector file',
    description:
      'Checks the text of a custom connector apiDefinition.swagger.json (OpenAPI 2.0) against ' +
      `${CHECKED} of the ${RULES.length} rules Microsoft names for its validator, and says for ` +
      'each finding the rule, the line and the repair. A valid answer means no error was found, ' +
      'not that Microsoft accepts the file. Nothing is sent anywhere.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The whole text of the file.' },
        ignore: {
          type: 'array',
          items: { type: 'string' },
          description: 'Names of rules to leave out.',
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    call: checkConnector,
  },
];

function checkConnector(args: Record<string, unknown>): Record<string, unknown> {
  const { text, ignore = [], ...others } = args;
  const [unknown] = Object.keys(others);
  if (unknown !== undefined) throw new ToolInputError(`Unknown argument: ${unknown}`);
  if (typeof text !== 'string') throw new ToolInputError('"text" must be a string');
  if (!isNames(ignore)) throw new ToolInputError('"ignore" must be a list of strings');
  if (text.length > MAX_LENGTH) {
    throw new ToolInputError(`"text" must not be longer than ${MAX_LENGTH} characters.`);
  }
  try {
    const findings = check(text, { ignore });
    return { valid: findings.every(({ level }) => level !== 'error'), findings };
  } catch (error) {
    if (error instanceof RangeError) throw new ToolInputError(error.message);
    throw error;
  }
}

function isNames(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((name) => typeof name === 'string');
}
