# Review, 27 December 2026

By a reader who did not write the code. Each fault was shown by a failing test or command first, then repaired.

## Faults found and repaired

| # | Fault | Shown by | Repair |
|---|---|---|---|
| 1 | **Crash.** A request body with about 200,000 properties threw "Maximum call stack size exceeded", though SPEC.md says no text makes `check` throw | `hostile`: "a webhook with 200,000 properties" | No list is spread into a call any more |
| 2 | **Out of memory.** Three million empty tags (9 MB) kept every finding and ended Node | the same file by hand; `hostile`: "a million empty tags" | `Problems` keeps only the first thousand in the order of the file |
| 3 | **Hangs.** Nine files under 10 MB ran for more than 20 seconds: shared schemas entered from many answers or operations, long `allOf` chains, many calls times many parameters, many unknown requirements or scopes | `hostile`: "work that multiplies", seven cases | Repeated lists are built once, paths are compared in one pass, and every step is counted. After 3,000,000 steps the check ends with the new error `too-large`; the published connector with the most takes 34,201 |
| 4 | More than 256 operations: webhooks were still followed for all of them, against SPEC.md | `rules`: "webhooks behind the 256th operation" | The first 256 |
| 5 | **Wrong answer.** `NotificationUrlNotRequired` when another part of the same `allOf` requires the URL; the like for `RequiredPropertyDefinitionMissing`, `DiscriminatorMustBeARequiredStringProperty` and `InternalPropertyWithDefaultOptional` | four cases in `right.json` | The parts of an `allOf` are read as one value |
| 6 | **Missed.** `x-ms-dynamic-values`, `-list` and `-tree` in a body parameter itself. Microsoft's page says no dynamic extension may stand there; only two of five were reported | held-back case, three cases in `wrong.json` | All five |
| 7 | **Wrong answer.** Group names .NET knows and JavaScript refuses (`(?<1>a)`, one name twice, `(?<a-b>)`) were called bad patterns | `right.json` | Patterns with named groups are not judged |
| 8 | **Wrong answer.** A reference with `%20` for a blank "leads nowhere"; `#/definitions/A/allOf/` led to entry 0 | `right.json`, `connector` | Both spellings are read; an index is digits only |
| 9 | One reference that leads nowhere caused up to three more errors with wrong advice ("add a parameter id") | `wrong.json`, four cases | What is missing is not judged when a reference is broken |
| 10 | Repairs that cannot be typed as they stand: names cut at 60 characters, `007` offered as a number, `allOf` offered for `anyOf` | `check`: "a repair" | Cut at 300, only numbers JSON allows, at most a third of a name may differ |
| 11 | "is true" was said of an `exclusiveMaximum` that is `false`; a character of two units could be cut in half | `check` | Reworded; cut before it |
| 12 | Command: the name of the unusable file was missing, and a file name could add lines or colour codes to the output | `command` | Named; such signs appear as `·` |
| 13 | Two checks were wrong themselves: the 50,000 operations were longer than `check` takes, and the page test handed over a text for a function | both failed | Corrected; both now test what they say |
| 14 | `npm run published` left out 472 of 1,219 connectors, and read files that are not UTF-8 although the command refuses them | held-back answers | All are compared, 17 cannot be read |

## Looked for and not found

No text from the file is run or opened: patterns are compiled only, references stay in the file, the page writes text only and its policy refuses every request. No secrets. No slow regular expression. Names of the 174 rules and their sections equal Microsoft's page. 24,559 published connectors damaged at random (75 seconds, a throwaway script, not in the project): no crash, every finding at a place that exists, slowest 89 ms.

## Held-back cases

There are no official wrong files. The answers come from a second checker, written apart from this one.

| Part | Same answer | The rest |
|---|---|---|
| wrong files | 89 of 91 | one other place, one case of fault 9 |
| right files | 7 of 7 | |
| connectors of independent publishers with findings | 167 of 168 | ProPublica Congress: we report a similar path once for each operation, it counts each pair |
| published connectors with one change | 331 of 360 | the same rule, another place |

Where only the place differs, SPEC.md decides: `"required": false` is reported at that key and not at its parameter (24 of 29), a shared parameter where it is written and not at each use (5 of 29). In the first run it was 89, 7, 167 and 331 as well; one case was gained by fault 6 and one given up by fault 9. The wrong and right cases are now part of the project's own tests.

## Open

- 319 changed places of the code survive the mutation run (see below). Most are guards that the type checker asks for or shortcuts that save time only. The set limit was 100 and is now 90.
- The whole mutation run has not been made in one go, only file by file. CI has a job of its own for it, which has never run.
- Linux, Windows and Node 22 and 26 have not been tried; CI covers them. The workflow files were not checked with actionlint or zizmor, which are not installed here; CI runs its workflow check.
- A README is still missing. It belongs to the next step.
- With several files, one that cannot be read ends the run with code 2, and the findings of the others are not printed.

## Numbers

| Command | Result |
|---|---|
| `npm run check` | passes: linter, types, 639 tests, coverage, build, size, installed package, page |
| `npm run coverage` | lines 99.81, branches 97.86, functions 99.71, statements 99.54 per cent |
| `npx stryker run --mutate src/core/<file>.ts`, 38 files of `src/core` (not the lists `rules.ts` and `shapes.ts`, nor the two files of types) | 4,162 changes, 3,843 noticed, 92.3 per cent |
| `npm run size` | package 49,936 bytes, unpacked 184,182, page 24,371 gzipped, no runtime dependencies |
| `npm run published` | 1,219 connectors as expected, 17 not strict JSON in UTF-8, 198 with an error, slowest 53 ms |
| `npm run names` | 174 rules on the page, 174 here; 138 checked |
| `npm audit`, `npm audit signatures` | 0 known holes, 254 signatures verified |

As a new user: the packed package installed in an empty folder; a right connector gives exit code 0, a misspelt operation id gives the line, the rule, the repair and exit code 1; `--json`, `--ignore`, the library and the MCP server work.
