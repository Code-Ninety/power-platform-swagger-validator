# Contributing

The most useful report is a connector that Microsoft's validator judges differently: open an issue with the smallest part of the file that shows it, and Microsoft's message.

To change the code you need Node 22.18 or newer and Google Chrome (for the page test).

```sh
npm ci --ignore-scripts
npm run check      # lint, types, tests with coverage, build, size, package, page
npm run published  # checks the connectors Microsoft has published (fetches 110 MB once)
npm run mutation   # changes the core on purpose: a test has to fail 9 times in 10 (over half an hour)
```

- A rule starts as a case in `test/cases/wrong.json` that fails. How each rule is read stands in MODULES.md.
- `src/core/` uses neither Node nor the browser, and has no dependencies.
- Pull requests are small and do one thing. CI has to pass.
