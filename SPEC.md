# What this is

For people who build custom connectors for Power Automate, Power Apps, Copilot Studio and Logic Apps. Before an upload or a pull request they want to know whether `apiDefinition.swagger.json` will pass. Microsoft's own check runs only on its side, after a sign-in. This tool applies the rules Microsoft names on its page "Fix Swagger Validator errors", on the command line, in a browser page or for an AI agent, and says for each fault the rule, the line and the repair. The file is never sent anywhere.

It is right when it finds the wrong places of `test/cases/wrong.json`, nothing in the right files, and in the connectors Microsoft has published exactly what `test/cases/published.json` says.

## Which rules

`src/core/rules.ts` holds the 174 names of the page (27 December 2026), spelt as there. 138 are checked. 36 are not, each with its reason, mostly that the page refers to a list or a limit it does not give. A rule is checked only when the page, Microsoft's page on the `x-ms-` extensions, its FAQ (256 operations) or OpenAPI 2.0 leaves one reading. Where two readings were left, the one that Microsoft's published connectors keep was taken. The readings stand in MODULES.md.

`error`: the page says must, not allowed, required or not found. `warning`: it says should or might. These levels are ours; the page has none.

Five findings are ours and have lower-case names: `json-syntax`, `too-deep`, `too-large`, `not-a-connector` (errors), `duplicate-key` (warning).

## Interface

```ts
check(text, { ignore? }): Finding[]   // [] = no checked rule is broken
RULES, RULES_PAGE                     // the list, and the address of the page
```

Types: `src/core/finding.ts`, `src/core/rules.ts`. A finding points at the smallest wrong thing; for something missing, at the object that lacks it. `line` and `column` are those of the key, in a list those of the value. A fault in a shared definition is reported once, where it is written. Sorted by place, then by rule. The same rule at the same place appears once. At most 1,000 findings.

`check` throws a RangeError for a text of more than 10,000,000 units and for a name in `ignore` that is neither a rule nor one of our five. Nothing in the text makes it throw. These end the check with one finding: `json-syntax`, `too-deep`, `not-a-connector` (no object, or none of `swagger`, `openapi`, `info`, `paths`), and a file with `openapi` instead of `swagger` (`SpecificationVersionIncorrect` at `/openapi`: connectors still take only OpenAPI 2.0).

**Messages.** Two sentences: `message` says what is wrong, with the names from the file in double quotes, and `fix` what to do. Our words, not Microsoft's. When a name leads nowhere, `fix` offers the nearest one there is (at most two letters and a third of the name changed, or only capitals); when a value is not allowed, the allowed ones. A foreign name is cut at 60 characters, in a repair at 300, so that it can be copied; control and direction characters appear as `·`. Example: `There is no operation with the id "ListDepot".` / `Write "ListDepots".`

**Command.** Options and exit codes: `HELP` in `src/command.ts`. For each finding

```
apiDefinition.swagger.json:31:15: error OperationIdNotFound: There is no operation with the id "ListDepot".
  fix: Write "ListDepots".
```

and at the end `1 error, 0 warnings in 1 file. 138 of Microsoft's 174 rules are checked; --rules names the others.` With `--json` a list of `{ path, findings }` and nothing else.

**MCP.** One tool, `check_connector`: `{ text, ignore? }` gives `{ valid, findings }`; `valid` means no error. Its description says "138 of the 174 rules".

**Page.** `--page` writes it as one HTML file. A text field "Your apiDefinition.swagger.json", "Or open a file", a status line ("1 error, 0 warnings", "No errors, no warnings"), the findings with a link to the rule and a button "Line 31" that marks the line, and a closed list "36 rules are not checked" with the reasons. `scripts/check-page.ts` uses it like a reader.

## Hostile input

- Own JSON reader, strict, at most 100 lists and objects inside each other. Keys are kept in a `Map`, never as keys of plain objects.
- A `$ref` is followed only inside the file, never fetched. Circles end. Schemas that branch and meet again are visited once for each question, not once for each way to them.
- With more than 256 operations, `TotalOperationsCountExceedsMaxAllowed` is reported and the checks that follow references from an operation, or compare paths with each other, cover the first 256.
- Shared schemas multiply: a small file can ask for thousands of millions of steps. Steps are counted, not timed. After 3,000,000 the check ends with the error `too-large` beside what was found so far; the published connector with the most takes 34,201.
- A `pattern` is compiled, never run; more than 10,000 characters are not judged. No expression of ours takes more than even time.
- 20 seconds is the limit for each case in `test/hostile.test.ts`, also on a slow machine that measures coverage.

## What it does not do

It does not call the API, read `apiProperties.json`, icons or `script.csx`, sign in, or upload. It does not convert OpenAPI 3. It does not judge spelling, style or length of descriptions. It does not name `x-ms-` fields it does not know: Microsoft adds new ones, and its own schema of the file calls 229 of 1,201 readable published connectors wrong, mostly for that. A clean answer is no promise that Microsoft accepts the file: 36 rules are open, and certification has other demands.
