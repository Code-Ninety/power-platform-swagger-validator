# Changelog

## [1.0.0] - 2026-12-27

First version.

- Checks `apiDefinition.swagger.json` of a Power Platform custom connector against 138 of the 174 rules on Microsoft's page. Each finding has the rule, the line and the repair.
- `--rules` lists all 174 rules, with the reason for each of the 36 that are not checked.
- `--page`: the checker as one HTML file for the browser. It sends nothing.
- `--strict`, `--ignore` and `--json` for builds.
- Library for JavaScript and TypeScript, and an MCP server with one tool.
