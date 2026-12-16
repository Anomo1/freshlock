# Changelog

Versions follow [SemVer](https://semver.org). Before 1.0, a new minor version may change behaviour.

## Unreleased

### Changed
- `init --github` writes `actions/checkout@v7`, which gives no Node.js 20 warning.

## 0.2.0 (2026-12-16)

### Added
- The action opens, updates and closes its own pull request (`mode: pull-request`).
- `init` finds where files came from and compares them, and `--github` writes the workflow.
- Downloads are checked before they replace anything.
- Edits made in your repo are protected.
- The rows and fields that changed are named, also for CSV, lists and objects.
- `update --dry-run`, `--force` and `--json`.
- Compressed sources (`.gz`), links to GitHub pages, and 11 more known sources.

### Fixed
- The action could not be used: the `v1` tag in the instructions never existed. Use `Anomo1/freshlock@v0`.
- A web page, an empty list or half a file could overwrite good data.
- `data.lock` could name files outside the project or inside `.git`.
- A source that was down for a moment failed the build.
- A source that never answered blocked the command forever.
- A change in a number above 2^53 went unnoticed.
- Line endings changed by Git counted as an edit.
- Three known sources had another file type than the file they were suggested for.

### Changed
- A file that still matches its source is fresh, however old. `max-age` now limits how long a difference may last.
- `fetch-error` is called `unverified` and is a warning until `max-age` runs out.
- `init` locks files that are identical to their source.
- Wrong use of a command ends with exit code 2.
- Needs Node.js 22 or newer. The action brings its own.

## 0.1.2 (2026-07-08)

- First versions: `init`, `add`, `check`, `update`.
