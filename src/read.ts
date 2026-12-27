/** Reads a whole stream as UTF-8 text. Stops at `maxBytes`, and at bytes that are not UTF-8. */
export async function readText(chunks: AsyncIterable<Uint8Array>, maxBytes: number) {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of chunks) {
    size += chunk.length;
    if (size > maxBytes) throw new RangeError(`The input is larger than ${maxBytes} bytes.`);
    parts.push(chunk);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts));
  } catch {
    throw new TypeError('The input is not UTF-8 text.');
  }
}
