// Addresses, names, patterns and schemes.
import type { JsonNode, ObjectNode } from './json.ts';
import { items, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import type { Kind } from './shapes.ts';
import { repeated } from './values.ts';
import { quote, whole } from './words.ts';

const HOST = /^(?:\[[0-9A-Fa-f:.]+\]|(?:[A-Za-z0-9._~-]|%[0-9A-Fa-f]{2})+)(?::\d+)?$/;
const URL_START = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s/?#]/;
const BLANK = /\s/;
const MIME = /^[^\s/;]+\/[^\s/;]+[ \t]*(?:;|$)/;
const PRINTABLE = /^[!-~]+$/;
const LABEL = /^[A-Za-z0-9-]+$/;
/** What .NET knows and JavaScript does not. */
const DOTNET = /\(\?(?![:=!]|<[=!])|\\[zZAGp]/;
const LONGEST_PATTERN = 10_000;

type Check = (value: JsonNode, text: string, report: Report) => void;

const host: Check = (value, text, report) => {
  if (HOST.test(text)) return;
  report(
    'HostNameNotValid',
    value,
    `The host ${quote(text)} is not a host name.`,
    'Write the name alone, such as "api.example.com", without scheme or path.',
  );
};

const basePath: Check = (value, text, report) => {
  if (text.startsWith('/')) return;
  report(
    'BasePathNotValid',
    value,
    `The base path ${quote(text)} does not start with a slash.`,
    `Write ${whole(`/${text}`)}.`,
  );
};

const url: Check = (value, text, report) => {
  if (URL_START.test(text) && !BLANK.test(text)) return;
  report(
    'UrlNotValid',
    value,
    `The address ${quote(text)} is not a full URL.`,
    'Write the whole address, such as "https://example.com/help".',
  );
};

const email: Check = (value, text, report) => {
  const [local = '', domain = '', ...more] = text.split('@');
  const labels = domain.split('.');
  const right = more.length === 0 && PRINTABLE.test(local) && labels.length > 1;
  if (right && labels.every((label) => LABEL.test(label))) return;
  report(
    'ContactEmailNotValid',
    value,
    `The contact address ${quote(text)} is not an email address.`,
    'Write an address such as "help@example.com".',
  );
};

const pattern: Check = (value, text, report) => {
  if (text.length > LONGEST_PATTERN || DOTNET.test(text)) return;
  try {
    // Compiled only, never run.
    new RegExp(text);
  } catch {
    report(
      'PatternShouldBeValidRegularExpression',
      value,
      `The pattern ${quote(text)} is not a regular expression.`,
      'Close every bracket, and escape the signs that are meant as text.',
    );
  }
};

const connectionId: Check = (value, text, report) => {
  if (text !== 'connectionId') return;
  report(
    'ConnectionIdParameterNotAllowed',
    value,
    'A parameter may not be called "connectionId".',
    'Give the parameter another name.',
  );
};

const CHECKS: Partial<Record<Kind, readonly (readonly [string, Check])[]>> = {
  root: [
    ['host', host],
    ['basePath', basePath],
  ],
  contact: [
    ['url', url],
    ['email', email],
  ],
  license: [['url', url]],
  externalDocs: [['url', url]],
  parameter: [
    ['pattern', pattern],
    ['name', connectionId],
  ],
  items: [['pattern', pattern]],
  header: [['pattern', pattern]],
  schema: [['pattern', pattern]],
};

export function checkTexts(kind: Kind, node: ObjectNode, report: Report): void {
  for (const [name, check] of CHECKS[kind] ?? []) {
    const value = member(node, name);
    const text = textOf(value);
    if (value !== undefined && text !== undefined) check(value, text, report);
  }
  if (kind === 'root' || kind === 'operation') {
    checkSchemes(node, report);
    checkMimeTypes(node, report);
  }
  if (kind === 'parameter') checkEmptyValue(node, report);
  if (kind === 'root') checkTags(node, report);
}

function checkSchemes(node: ObjectNode, report: Report): void {
  const list = member(node, 'schemes');
  if (list?.kind === 'array' && list.items.length === 0) {
    report(
      'SchemesArrayEmpty',
      list,
      'The list "schemes" is empty.',
      'Write ["https"], or remove "schemes".',
    );
  }
  for (const value of items(list)) {
    const scheme = textOf(value);
    if (scheme === undefined || scheme === 'http' || scheme === 'https') continue;
    const socket = scheme === 'ws' || scheme === 'wss';
    report(
      socket ? 'SchemeNotSupported' : 'SchemeNotValid',
      value,
      `The scheme ${quote(scheme)} ${socket ? 'is not supported' : 'is not one of OpenAPI 2.0'}.`,
      'Write "https".',
    );
  }
}

function checkMimeTypes(node: ObjectNode, report: Report): void {
  for (const name of ['consumes', 'produces']) {
    for (const value of items(member(node, name))) {
      const text = textOf(value);
      if (text === undefined || MIME.test(text)) continue;
      report(
        'MimeTypeNotValid',
        value,
        `The MIME type ${quote(text)} is not of the form "type/subtype".`,
        'Write a type such as "application/json".',
      );
    }
  }
}

function checkEmptyValue(node: ObjectNode, report: Report): void {
  const value = member(node, 'allowEmptyValue');
  const place = textOf(member(node, 'in'));
  if (value?.kind !== 'scalar' || value.value !== true) return;
  if (place === 'query' || place === 'formData') return;
  report(
    'AllowEmptyValueOnlyValidForQueryFormData',
    value,
    'Only query and formData parameters may have "allowEmptyValue".',
    'Remove "allowEmptyValue".',
  );
}

function checkTags(node: ObjectNode, report: Report): void {
  const names = items(member(node, 'tags')).flatMap((tag) => member(tag, 'name') ?? []);
  for (const name of repeated(names)) {
    report(
      'TagRedefined',
      name,
      `The tag ${quote(textOf(name))} is defined twice.`,
      'Remove one of the two tags.',
    );
  }
}
