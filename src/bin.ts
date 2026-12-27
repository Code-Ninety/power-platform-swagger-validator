#!/usr/bin/env node
import { createReadStream, readFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { run } from './command.ts';
import { MAX_LENGTH } from './core/check.ts';
import { answerLines } from './mcp/lines.ts';
import { createServer } from './mcp/server.ts';
import { tools } from './mcp/tools.ts';
import { readText } from './read.ts';

// A reader that stops early, such as `head`, is not an error.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  process.exit(error.code === 'EPIPE' ? 0 : 2);
});

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

process.exitCode = await run(process.argv.slice(2), {
  version,
  read: (path) => readText(path === '-' ? process.stdin : createReadStream(path), 3 * MAX_LENGTH),
  page: () => readFileSync(new URL('../dist-page/index.html', import.meta.url), 'utf8'),
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  serve: () => {
    const answer = createServer({ name: 'power-platform-swagger-validator', version, tools });
    return pipeline(process.stdin, (input) => answerLines(input, answer), process.stdout);
  },
});
