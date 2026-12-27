import { check, MAX_LENGTH } from '../core/check.ts';
import { type Tool, ToolInputError } from './server.ts';

const position = { type: 'integer', minimum: 1 };

export const tools: readonly Tool[] = [
  {
    name: 'check_text',
    title: 'Check a text',
    description: 'Lists blanks at the end of lines, with line and column.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', maxLength: MAX_LENGTH } },
      required: ['text'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        findings: {
          type: 'array',
          items: {
            type: 'object',
            properties: { line: position, column: position, message: { type: 'string' } },
            required: ['line', 'column', 'message'],
          },
        },
      },
      required: ['findings'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    call({ text, ...others }) {
      const unknown = Object.keys(others);
      if (unknown.length > 0) throw new ToolInputError(`Unknown argument: ${unknown.join(', ')}`);
      if (typeof text !== 'string') throw new ToolInputError('"text" must be a string.');
      if (text.length > MAX_LENGTH) {
        throw new ToolInputError(`"text" must not be longer than ${MAX_LENGTH} characters.`);
      }
      return { findings: check(text) };
    },
  },
];
