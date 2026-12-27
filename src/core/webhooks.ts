// Webhooks: which operations are one, and where the notification URL may stand.
import type { Connector, Operation } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { isTrue, member, textOf } from './nodes.ts';
import { isMarked, type Marked, markedReader } from './notification-urls.ts';
import type { Report, RuleGroup } from './report.ts';

interface Webhook {
  urls: boolean;
  content: boolean;
  webhook: boolean;
}

export const checkWebhooks: RuleGroup = (connector, report) => {
  const marked = markedReader(connector);
  const known = new Map<Operation, Webhook>();
  for (const operation of connector.operations) {
    known.set(operation, classify(operation, marked, report));
  }
  for (const [operation, kind] of known) {
    checkWebhook(operation, kind, report);
    checkNotification(connector, operation, kind, known, report);
  }
  checkPositions(connector, report);
};

function classify(
  operation: Operation,
  marked: (parameter: ObjectNode) => Marked[],
  report: Report,
): Webhook {
  let urls = false;
  for (const parameter of operation.parameters) {
    if (textOf(member(parameter, 'in')) !== 'body') continue;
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

function checkWebhook({ node }: Operation, kind: Webhook, report: Report): void {
  if (!kind.webhook) return;
  if (!kind.content) {
    report(
      'OperationMustHaveNotificationContentExtension',
      node,
      'This webhook does not describe what it receives.',
      'Add "x-ms-notification-content" with a "schema" to the path.',
    );
  }
  if (!kind.urls) {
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
  if (id === undefined || target === undefined || known.get(target)?.webhook) return;
  report(
    'NotificationOperationMustBeWebhook',
    id,
    'The operation named here is not a webhook.',
    'Name the operation that registers the webhook.',
  );
}

/** The mark means something only in the body of a request. */
function checkPositions(connector: Connector, report: Report): void {
  const input = inputSchemas(connector, report);
  const done = new Set<object>();
  const answers = connector.operations.flatMap((operation) => [...operation.responses.values()]);
  for (const answer of answers) {
    const reached = connector.schemasFrom(member(answer, 'schema'));
    if (done.has(reached)) continue;
    done.add(reached);
    for (const { schema } of reached) if (!input.has(schema)) notAllowed(schema, report);
  }
}

/** The schemas of all bodies; the other parameters are judged on the way. */
function inputSchemas(connector: Connector, report: Report): Set<ObjectNode> {
  const input = new Set<ObjectNode>();
  for (const parameter of connector.operations.flatMap((operation) => operation.parameters)) {
    if (textOf(member(parameter, 'in')) !== 'body') {
      notAllowed(parameter, report);
      continue;
    }
    for (const { schema } of connector.schemasFrom(member(parameter, 'schema'))) input.add(schema);
  }
  return input;
}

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
