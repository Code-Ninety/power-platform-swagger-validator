// Webhooks: which operations are one, and where the notification URL may stand.
import type { Connector, Operation } from './connector.ts';
import { isBody } from './dynamic-names.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { isTrue, member, textOf } from './nodes.ts';
import { isMarked, type Marked, markedReader } from './notification-urls.ts';
import { MOST_OPERATIONS } from './operations.ts';
import type { Report, RuleGroup } from './report.ts';
import { reachedFrom } from './schema-walk.ts';

interface Webhook {
  urls: boolean;
  content: boolean;
  webhook: boolean;
}

export const checkWebhooks: RuleGroup = (connector, report) => {
  const marked = markedReader(connector);
  const operations = connector.operations.slice(0, MOST_OPERATIONS);
  const known = new Map<Operation, Webhook>();
  for (const operation of operations) known.set(operation, classify(operation, marked, report));
  for (const [operation, kind] of known) {
    checkWebhook(operation, kind, report);
    checkNotification(connector, operation, kind, known, report);
  }
  checkPositions(connector, operations, report);
};

function classify(
  operation: Operation,
  marked: (parameter: ObjectNode) => Marked[],
  report: Report,
): Webhook {
  let urls = false;
  for (const parameter of operation.parameters) {
    if (!isBody(parameter)) continue;
    urls ||= isMarked(parameter);
    for (const property of marked(parameter)) {
      urls = true;
      checkProperty(property, report);
    }
  }
  const content = [operation.item, operation.node].some((holder) =>
    holder.members.has('x-ms-notification-content'),
  );
  const webhook = urls || (content && operation.node.members.has('x-ms-trigger'));
  return { urls, content, webhook };
}

function checkProperty({ schema, required, internal }: Marked, report: Report): void {
  if (textOf(member(schema, 'type')) !== 'string') {
    report(
      'NotificationUrlNotString',
      schema,
      'The notification URL is not of type string.',
      'Write "type": "string".',
    );
  }
  if (!internal) {
    report(
      'NotificationUrlNotInternal',
      schema,
      'The notification URL is shown to the person who builds the flow.',
      'Add "x-ms-visibility": "internal".',
    );
  }
  if (!required) {
    report(
      'NotificationUrlNotRequired',
      schema,
      'The notification URL, or an object above it, is not required.',
      'List each step to it in "required".',
    );
  }
}

function checkWebhook({ node, complete }: Operation, kind: Webhook, report: Report): void {
  if (!kind.webhook) return;
  if (!kind.content) {
    report(
      'OperationMustHaveNotificationContentExtension',
      node,
      'This webhook does not describe what it receives.',
      'Add "x-ms-notification-content" with a "schema" to the path.',
    );
  }
  if (!kind.urls && complete) {
    report(
      'WebhookOperationsMissingNotificationUrlProperty',
      node,
      'This webhook has no property for the notification URL.',
      'Mark the property of the body with "x-ms-notification-url": true.',
    );
  }
}

function checkNotification(
  connector: Connector,
  { node }: Operation,
  own: Webhook,
  known: ReadonlyMap<Operation, Webhook>,
  report: Report,
): void {
  const notification: JsonNode | undefined = member(node, 'x-ms-notification');
  if (notification === undefined) return;
  if (own.webhook) {
    report(
      'NotificationExtensionNotSupportedInWebhookOperation',
      notification,
      'A webhook operation cannot have "x-ms-notification".',
      'Remove "x-ms-notification".',
    );
    return;
  }
  if (!node.members.has('x-ms-trigger')) {
    report(
      'NotificationExtensionSupportedForTriggerOnly',
      notification,
      'Only a trigger can have "x-ms-notification".',
      'Add "x-ms-trigger", or remove "x-ms-notification".',
    );
  }
  const id = member(notification, 'operationId');
  const target = connector.byId.get(textOf(id) ?? '');
  const kind = target === undefined ? undefined : known.get(target);
  if (id === undefined || kind === undefined || kind.webhook) return;
  report(
    'NotificationOperationMustBeWebhook',
    id,
    'The operation named here is not a webhook.',
    'Name the operation that registers the webhook.',
  );
}

/** The mark means something only in the body of a request. */
function checkPositions(
  { follow }: Connector,
  operations: readonly Operation[],
  report: Report,
): void {
  const parameters = operations.flatMap((operation) => operation.parameters);
  const bodies = parameters.filter(isBody);
  for (const parameter of parameters) {
    if (!isBody(parameter)) notAllowed(parameter, report);
  }
  const answers = operations.flatMap((operation) => [...operation.responses.values()]);
  const input = new Set(schemasOf(follow, bodies));
  for (const schema of schemasOf(follow, answers)) {
    if (!input.has(schema)) notAllowed(schema, report);
  }
}

/** Every schema behind the `schema` of these parameters or answers. */
const schemasOf = (follow: Connector['follow'], holders: readonly ObjectNode[]): ObjectNode[] =>
  reachedFrom(
    follow,
    holders.map((holder) => member(holder, 'schema')),
  ).map(({ schema }) => schema);

function notAllowed(node: ObjectNode, report: Report): void {
  const mark = member(node, 'x-ms-notification-url');
  if (mark === undefined || !isTrue(mark)) return;
  report(
    'NotificationUrlNotAllowedInThisPosition',
    mark,
    'The notification URL may only stand in the body of a request.',
    'Remove "x-ms-notification-url" here.',
  );
}
