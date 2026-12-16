# Freshlock

## How to
- What: a Node.js command line tool and GitHub Action that keeps copied data files equal to their source.
- Install: `npm install`. Test: `npm test` (also builds `dist/`).
- Run here: `node dist/cli.js check`.
- Files: see the table in `docs/DESIGN.md`. Website: `docs/index.html`, served by GitHub Pages. Its questions are the
  same as in the README: change both.
- Pictures: `design/pictures.mjs` (needs Playwright, see its first lines).
- Release: same version in `package.json` and `CHANGELOG.md`, commit, push a tag like `v0.2.0`. The workflow
  tests, publishes the GitHub release and moves the `v0` tag that users of the action follow.
- npm: run the workflow `npm` by hand after the release. It needs trusted publishing, set on npmjs.com.

## Traps
- Commit `dist/`. The action and `npx github:Anomo1/freshlock` run it. CI fails if it is out of date.
- The first hash of `fingerprints()` is stored in lock files. Changing it makes every locked file look edited.
- `##[command]` works anywhere in a line of a GitHub log. Print foreign text only through `printPlain` in the action.
- `examples/data/countries.json` is there to show the action at work on this repository.

## Verify
`npm test`
