// The old extensions without their new twin: a name of theirs can mean two things.
import type { Call, Context } from './dynamic-call.ts';
import { isBodyProperty, nameOf } from './dynamic-names.ts';
import { asObject, member, textOf } from './nodes.ts';
import { quote } from './words.ts';

export function checkOld(call: Call, context: Context): void {
  const twin = call.kind === 'values' ? 'x-ms-dynamic-list' : 'x-ms-dynamic-properties';
  if (call.field.members.has(twin)) return;
  const group = call.kind === 'values' ? 'DynamicList' : 'DynamicProperties';
  for (const value of asObject(member(call.node, 'parameters'))?.members.values() ?? []) {
    const name = textOf(member(asObject(value), 'parameter'));
    if (name === undefined) continue;
    context.connector.count(call.source.parameters.length);
    const parameter = call.source.parameters.some((one) => nameOf(one) === name);
    const property = isBodyProperty(context.connector, call.source, name);
    if (parameter && property) {
      context.report(
        `${group}ExtensionRequiredForAmbiguousReferences`,
        call.node,
        `${quote(name)} is a parameter and a property of the body.`,
        `Add ${quote(twin)} beside this, and give the full path there.`,
      );
    } else if (!parameter && (property || name.includes('/'))) {
      context.report(
        `${group}ExtensionRequiredForNonParameterReferences`,
        call.node,
        `${quote(name)} is not a parameter but a property of the body.`,
        `Add ${quote(twin)} beside this, and give the full path there.`,
      );
    }
  }
}
