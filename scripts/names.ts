// Compares the names in src/core/rules.ts with those on Microsoft's page today.
import assert from 'node:assert/strict';
import { RULES, RULES_PAGE } from '../src/index.ts';

const answer = await fetch(RULES_PAGE);
assert.equal(answer.status, 200);
const page = await answer.text();
const rows = page.matchAll(/<tr>\s*<td[^>]*>(.*?)<\/td>/gs);
const today = [...rows].map(([, cell = '']) => cell.replaceAll(/<[^>]*>|\s/g, ''));
const ours = RULES.map(({ name }) => name);
const added = today.filter((name) => !ours.includes(name));
const removed = ours.filter((name) => !today.includes(name));
console.log(`${today.length} rules on the page, ${ours.length} here`);
assert.deepEqual({ added, removed }, { added: [], removed: [] });
