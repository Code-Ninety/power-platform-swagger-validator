import { type Answer, failure, PARSE_ERROR } from './server.ts';

/** The longest message that is read, in UTF-16 units. */
export const MAX_MESSAGE = 16_000_000;

/** Reads one JSON message per line and yields one line per answer. */
export async function* answerLines(
  input: AsyncIterable<Uint8Array>,
  answer: Answer,
  maxMessage = MAX_MESSAGE,
): AsyncGenerator<string> {
  for await (const line of splitLines(input, maxMessage)) {
    const reply = await answerLine(line, answer);
    if (reply !== undefined) yield `${JSON.stringify(reply)}\n`;
  }
}

async function answerLine(line: string | undefined, answer: Answer) {
  if (line === undefined) return failure(undefined, PARSE_ERROR, 'The message is too long.');
  if (line.trim() === '') return undefined;
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return failure(undefined, PARSE_ERROR, 'The message is not valid JSON.');
  }
  return answer(message);
}

/** Yields each line, or `undefined` in place of a line longer than `maxLength`. */
async function* splitLines(input: AsyncIterable<Uint8Array>, maxLength: number) {
  const decoder = new TextDecoder();
  let pieces: string[] = [];
  let length = 0;
  const add = (piece: string) => {
    length += piece.length;
    if (length > maxLength) pieces = [];
    else pieces.push(piece);
  };
  const take = () => {
    const line = length > maxLength ? undefined : pieces.join('');
    pieces = [];
    length = 0;
    return line;
  };
  for await (const chunk of input) {
    const [first = '', ...rest] = decoder.decode(chunk, { stream: true }).split('\n');
    add(first);
    for (const piece of rest) {
      yield take();
      add(piece);
    }
  }
  if (length > 0) yield take();
}
