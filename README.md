# Swagger validator for a Power Platform custom connector

[![Tests](https://github.com/Code-Ninety/power-platform-swagger-validator/actions/workflows/ci.yml/badge.svg)](https://github.com/Code-Ninety/power-platform-swagger-validator/actions/workflows/ci.yml) [![Security](https://github.com/Code-Ninety/power-platform-swagger-validator/actions/workflows/security.yml/badge.svg)](https://github.com/Code-Ninety/power-platform-swagger-validator/actions/workflows/security.yml)

This swagger validator checks the `apiDefinition.swagger.json` of a Power Platform custom connector against the rules Microsoft names for its own validator, and gives you the rule, the line and the repair.

It is for people who build connectors for Power Automate, Power Apps, Copilot Studio or Logic Apps and want to find mistakes before an upload or a pull request. You need Node.js 22 or newer. There is no sign-in, and your file is sent nowhere.

## Try it

In the folder of your connector:

```bash
npx power-platform-swagger-validator apiDefinition.swagger.json
```

For [the example in this repository](https://github.com/Code-Ninety/power-platform-swagger-validator/blob/main/examples/apiDefinition.swagger.json), which has three mistakes in it, the answer is:

```text
apiDefinition.swagger.json:20:15: error OperationIdNotFound: There is no operation with the id "ListDepot".
  fix: Write "ListDepots".
apiDefinition.swagger.json:28:63: error SchemaReferenceNotFound: The reference "#/definitions/ParcelLst" leads nowhere.
  fix: Write "#/definitions/ParcelList", or add the missing entry.
apiDefinition.swagger.json:36:24: warning PathParameterMissingEncoding: The path parameter does not say how its value is encoded.
  fix: Add "x-ms-url-encoding": "single".
2 errors, 1 warning in 1 file. 138 of Microsoft's 174 rules are checked; --rules names the others.
```

The first mistake is in a dynamic list that calls an operation which does not exist. A JSON schema cannot see that, because it does not compare one part of the file with another.

No connector at hand? Check one that Microsoft publishes. It gets three warnings:

```bash
curl -s https://raw.githubusercontent.com/microsoft/PowerPlatformConnectors/78d388d5eeeffa6f12d509445aedea70c96f001d/custom-connectors/HtmlToText/apiDefinition.swagger.json | npx power-platform-swagger-validator -
```

## Use it in the browser

This writes the checker as one HTML file:

```bash
npx power-platform-swagger-validator --page > checker.html
```

Open `checker.html` and paste your file or choose it. The page checks while you type and works without a network connection. You can pass it on to a colleague who has no Node.js.

![The page with the example file: two errors and one warning, each with its line, its rule and the repair; line 20 is marked in the text](https://raw.githubusercontent.com/Code-Ninety/power-platform-swagger-validator/main/docs/page.png)

## Which rules it checks

Microsoft lists 174 rules on its page [Fix Swagger Validator errors](https://learn.microsoft.com/en-us/connectors/custom-connectors/certification-swagger-validator-rules). The tool checks 138 of them, under the names Microsoft uses, so you can look each one up. Among them:

- calls in `x-ms-dynamic-values`, `-list`, `-schema`, `-properties` and `-tree` that name a missing operation or parameter, or leave out a required one
- webhooks without a usable notification URL
- references that lead nowhere or in a circle
- operation ids, paths and parameters that stand there twice
- security definitions, default values and `enum` lists that do not fit

The other 36 are not checked, mostly because the page refers to a limit or a list and does not give it. `--rules` prints all 174 and the reason for each open one:

```bash
npx power-platform-swagger-validator --rules
```

An "error" is a rule that says must or not allowed, a "warning" one that says should or might. Microsoft's page has no such levels, they are ours.

## Use it before every pull request

You can give it many files at once:

```bash
npx --yes power-platform-swagger-validator connectors/*/apiDefinition.swagger.json
```

The exit code is 0 without errors, 1 with errors and 2 when a file could not be read, so a build stops by itself. `--strict` lets warnings count too, `--ignore PathParameterMissingEncoding` leaves a rule out, and `--json` prints the findings for a program. `--help` lists all options.

## How we checked it

Microsoft publishes 1,219 connector definitions on GitHub. We ran the tool over all of them:

| Result | Files |
| :--- | ---: |
| No error | 1,004 |
| At least one error | 198 |
| Cannot be read, because it is not strict JSON in UTF-8 | 17 |

Those 198 files are live although they break a rule as it is written. **So an error here means that the file breaks the written rule, and not that Microsoft will certainly refuse it.** The most frequent one, in 36 files, is a key beside a `$ref`.

We wrote a second checker apart from this one and compared the two file by file. Where they differed, we read the rule and the file, and corrected the one that was wrong. The settled number of findings for each file and rule is in [`published.json`](https://github.com/Code-Ninety/power-platform-swagger-validator/blob/main/test/cases/published.json). To repeat the run, which downloads the connectors (about 110 MB on disk):

```bash
git clone https://github.com/Code-Ninety/power-platform-swagger-validator.git
cd power-platform-swagger-validator
npm ci --ignore-scripts
npm run published
```

Microsoft has no official set of wrong files. We made our own: at least one for each of the 138 rules, 336 in the main list, and 85 right files that come close to a mistake. `npm test` runs them. We have not compared the answers with Microsoft's own validator, because it needs a sign-in.

Machines check every change, and [anyone can read the runs](https://github.com/Code-Ninety/power-platform-swagger-validator/actions):

- More than 600 tests, on Linux, macOS and Windows with Node.js 22, 24 and 26. They cover 99% of the lines.
- Microsoft's 1,219 published connectors: every finding has to be the settled one.
- The browser page in Chrome: it works and sends nothing.
- CodeQL, a search for secrets in the whole history, and an audit of the tools for known holes.

## What it does not do

- It does not replace Microsoft's check. A clean answer is no promise that Microsoft accepts the file. Before you submit, run [`paconn validate`](https://learn.microsoft.com/en-us/connectors/custom-connectors/paconn-cli), which signs in and sends the file to Microsoft.
- It reads only `apiDefinition.swagger.json`. For `apiProperties.json` and `script.csx` there is [ppcv](https://github.com/troystaylor/ppcv).
- It does not take OpenAPI 3, because custom connectors do not either. It says so and stops.
- It does not call your API, so it cannot tell whether the file describes it correctly.
- It does not change your file. You make the repairs.
- The browser page has been tried in Chrome only.

## How it works

The tool reads the JSON itself, so that it knows the line of every key. It then follows references, dynamic lists and webhooks through the file the way a connector uses them. A name that leads nowhere is compared with the names that exist, and the nearest one is offered. It has no dependencies.

## Use it from JavaScript or an AI client

```js
import { readFileSync } from 'node:fs';
import { check } from 'power-platform-swagger-validator';

const text = readFileSync('apiDefinition.swagger.json', 'utf8');
for (const { line, rule, fix } of check(text)) {
  console.log(line, rule, fix); // 20 OperationIdNotFound Write "ListDepots".
}
```

`npx power-platform-swagger-validator mcp` starts an MCP server with one tool, `check_connector`, so that an AI client can check a connector file it wrote. In the client's settings:

```json
{
  "mcpServers": {
    "connector-check": {
      "command": "npx",
      "args": ["-y", "power-platform-swagger-validator", "mcp"]
    }
  }
}
```

## Help and licence

[Issues](https://github.com/Code-Ninety/power-platform-swagger-validator/issues) | [Changelog](https://github.com/Code-Ninety/power-platform-swagger-validator/blob/main/CHANGELOG.md) | [Contributing](https://github.com/Code-Ninety/power-platform-swagger-validator/blob/main/CONTRIBUTING.md) | [Security](https://github.com/Code-Ninety/power-platform-swagger-validator/blob/main/SECURITY.md) | [MIT licence](https://github.com/Code-Ninety/power-platform-swagger-validator/blob/main/LICENSE)

Microsoft did not make or approve this tool. If its validator judges a file differently, please open an issue with the smallest part that shows it.

Maintained by [Code Ninety, Dynamics 365 consulting](https://codeninety.com/services/microsoft-dynamics-365-partner)
