# Contributing

```sh
npm install
npm test
```

`npm test` compiles `src/` to `dist/` and runs the tests against a local server, a local Git remote and a
stand-in for the GitHub API. Commit `dist/` with your change: the action runs it as it is, and CI checks that it matches.

## Add a known source

Add a line to [`src/registry.ts`](src/registry.ts). The file should be one that many projects copy under a
recognizable name, at an address its maintainers keep stable, and of the same type as the name that matches.

## Ground rules

- No runtime dependencies.
- Never replace data that cannot be checked. Never lose an edit.
- Treat downloads, file names and `data.lock` as written by a stranger. Print them through `clean()`.
- A fix comes with a test that fails without it.

The reasons behind the design are in [docs/DESIGN.md](docs/DESIGN.md).
