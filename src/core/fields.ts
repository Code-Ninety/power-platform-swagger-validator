// Fixed names, types and values: what OpenAPI 2.0 allows in each object, whatever it means.
import { checkLimits } from './field-limits.ts';
import { checkRequired, checkVersion } from './field-required.ts';
import { checkSecurityScheme } from './field-security.ts';
import { checkTexts } from './field-texts.ts';
import { checkTypes } from './field-types.ts';
import { checkValues } from './field-values.ts';
import type { RuleGroup } from './report.ts';
import { isReference, walk } from './walk.ts';
import { suggester } from './words.ts';

export const checkFields: RuleGroup = ({ root }, report) => {
  const nearest = suggester();
  checkVersion(root, report);
  walk(root, 'root', (kind, node) => {
    if (isReference(kind, node)) return;
    checkTypes(kind, node, { report, nearest });
    checkRequired(kind, node, report);
    checkValues(kind, node, { report, nearest });
    checkLimits(node, report);
    checkTexts(kind, node, report);
    if (kind === 'securityScheme') checkSecurityScheme(node, report);
  });
};
