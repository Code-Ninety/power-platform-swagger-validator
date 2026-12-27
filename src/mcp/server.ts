/**
 * The part of the Model Context Protocol that a server with tools needs, without a package:
 * revision 2026-07-28 (every request carries its version) and the older revisions that open
 * with `initialize`. The tool list never changes, so there is nothing to subscribe to.
 * https://modelcontextprotocol.io/specification/2026-07-28
 */

export interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: { type: 'object'; [keyword: string]: unknown };
  outputSchema?: { type: 'object'; [keyword: string]: unknown };
  annotations?: Record<string, boolean>;
  /** Returns the structured result. Throws `ToolInputError` when the arguments are wrong. */
  call(args: Record<string, unknown>): Record<string, unknown>;
}

/** Wrong arguments. The message goes to the model, so it says what to change. */
export class ToolInputError extends Error {}

export interface ServerOptions {
  name: string;
  version: string;
  tools: readonly Tool[];
}

type Id = string | number;
type Fields = Record<string, unknown>;
export type Answer = (message: unknown) => Fields | undefined;

const MODERN = '2026-07-28';
// 2025-03-26 is left out: it obliges servers to accept several messages in one array.
const LEGACY = ['2025-11-25', '2025-06-18', '2024-11-05'];

export const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
const UNSUPPORTED_VERSION = -32022;

const META = 'io.modelcontextprotocol/';
const CACHE = { ttlMs: 3_600_000, cacheScope: 'public' };

class ProtocolError extends Error {
  readonly code: number;
  readonly data: Fields | undefined;
  constructor(code: number, message: string, data?: Fields) {
    super(message);
    this.code = code;
    this.data = data;
  }
}

export function failure(id: Id | undefined, code: number, message: string, data?: Fields): Fields {
  const error = data === undefined ? { code, message } : { code, message, data };
  return id === undefined ? { jsonrpc: '2.0', error } : { jsonrpc: '2.0', id, error };
}

/** Returns a function that answers one message; notifications get no answer. */
export function createServer({ name, version, tools }: ServerOptions): Answer {
  const serverInfo = { name, version };
  const capabilities = { tools: {} };
  let opened = false;

  function initialize(params: Fields): Fields {
    opened = true;
    const asked = params['protocolVersion'];
    const protocolVersion = LEGACY.find((known) => known === asked) ?? LEGACY[0];
    return { protocolVersion, capabilities, serverInfo };
  }

  function legacy(method: string, params: Fields): Fields {
    if (method === 'initialize') return initialize(params);
    if (method === 'ping') return {};
    if (!opened) {
      throw new ProtocolError(INVALID_PARAMS, `Missing _meta["${META}protocolVersion"].`);
    }
    if (method === 'tools/list') return { tools: tools.map(describe) };
    if (method === 'tools/call') return callTool(tools, params);
    throw new ProtocolError(METHOD_NOT_FOUND, `Unknown method: ${method}`);
  }

  function modern(method: string, params: Fields): Fields {
    if (method === 'server/discover') {
      return { supportedVersions: [MODERN], capabilities, ...CACHE };
    }
    if (method === 'tools/list') return { tools: tools.map(describe), ...CACHE };
    if (method === 'tools/call') return callTool(tools, params);
    throw new ProtocolError(METHOD_NOT_FOUND, `Unknown method: ${method}`);
  }

  function result(method: string, params: Fields): Fields {
    const meta = isFields(params['_meta']) ? params['_meta'] : {};
    const asked = meta[`${META}protocolVersion`];
    if (asked === undefined) return legacy(method, params);
    if (asked !== MODERN) {
      const requested = typeof asked === 'string' ? asked : 'not a string';
      const data = { supported: [MODERN], requested };
      throw new ProtocolError(UNSUPPORTED_VERSION, 'Unsupported protocol version', data);
    }
    if (!isFields(meta[`${META}clientCapabilities`])) {
      throw new ProtocolError(INVALID_PARAMS, `Missing _meta["${META}clientCapabilities"].`);
    }
    return {
      resultType: 'complete',
      ...modern(method, params),
      _meta: { [`${META}serverInfo`]: serverInfo },
    };
  }

  return (message) => {
    if (!isFields(message) || typeof message['method'] !== 'string') {
      return failure(undefined, INVALID_REQUEST, 'The message is not a JSON-RPC request.');
    }
    const { id, method, params = {} } = message;
    if (id === undefined) return undefined;
    if (typeof id !== 'string' && !Number.isInteger(id)) {
      return failure(undefined, INVALID_REQUEST, 'The request id must be a string or an integer.');
    }
    try {
      if (!isFields(params)) throw new ProtocolError(INVALID_PARAMS, 'params must be an object.');
      return { jsonrpc: '2.0', id, result: result(method as string, params) };
    } catch (error) {
      if (error instanceof ProtocolError) {
        return failure(id as Id, error.code, error.message, error.data);
      }
      return failure(id as Id, INTERNAL_ERROR, 'Internal error');
    }
  };
}

function describe({ call: _, ...description }: Tool) {
  return description;
}

function callTool(tools: readonly Tool[], params: Fields): Fields {
  const { name, arguments: args = {} } = params;
  const tool = tools.find((known) => known.name === name);
  if (tool === undefined) {
    throw new ProtocolError(INVALID_PARAMS, `Unknown tool: ${JSON.stringify(name)}`);
  }
  if (!isFields(args)) throw new ProtocolError(INVALID_PARAMS, 'arguments must be an object.');
  try {
    const structuredContent = tool.call(args);
    const text = JSON.stringify(structuredContent);
    return { content: [{ type: 'text', text }], structuredContent, isError: false };
  } catch (error) {
    if (!(error instanceof ToolInputError)) throw error;
    return { content: [{ type: 'text', text: error.message }], isError: true };
  }
}

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
