<p align="center">
  <img src="docs/banner.png" width="100%" alt="Freshlock: the data files you copied into your repo, kept up to date by pull request">
</p>

<p align="center">
  <a href="#start">Start</a> ·
  <a href="#commands">Commands</a> ·
  <a href="#questions">Questions</a> ·
  <a href="https://anomo1.github.io/freshlock/">Website</a>
</p>

<p align="center">
  <a href="https://github.com/Anomo1/freshlock/actions/workflows/ci.yml"><img src="https://github.com/Anomo1/freshlock/actions/workflows/ci.yml/badge.svg" alt="Tests"></a>
  <a href="https://github.com/Anomo1/freshlock/releases/latest"><img src="https://img.shields.io/github/v/release/Anomo1/freshlock?color=12314a&label=release" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/dependencies-0-12314a" alt="No dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-12314a" alt="MIT license"></a>
</p>

**Freshlock is Dependabot for the data files in your repo.** It is a command line tool and GitHub Action that
remembers where each copied JSON, CSV or text file came from, checks every download before it trusts it, and
opens a pull request when the source changes.

You copied `countries.json` into your project once. Nobody has looked at it since. Meanwhile:

| A copy from December 2025 | What it got wrong by December 2026 |
| :-- | :-- |
| [Disposable email domains](https://github.com/disposable-email-domains/disposable-email-domains) | 6,821 of 11,752 domains are missing |
| [Countries](https://github.com/mledoze/countries) | Bulgaria still pays in lev. It uses the euro |
| [Time zones](https://github.com/vvo/tzdb) | 3 zones are missing, 167 of 317 changed |

<p align="center">
  <img src="docs/terminal.png" width="760" alt="freshlock update: Bulgaria changed from lev to euro, 6,821 email domains were added, and a price list was refused because the server sent a login page">
</p>

## Start

You need [Node.js](https://nodejs.org) 22 or newer. In your project:

```sh
npx github:Anomo1/freshlock init --github
```

This finds your data files and compares them with links in your project and with
[well-known sources](src/registry.ts). Files that are identical to their source are locked. For the others it
shows the command that updates them. It also adds
[a workflow](#in-github-actions). Commit `data.lock` and the workflow, and allow pull requests once under
**Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**.

From then on, changes come to you:

<p align="center">
  <img src="docs/pull-request.png" width="760" alt="A pull request opened by Freshlock that lists the countries that changed">
</p>

## What it protects you from

| The source | Your file | You see |
| :-- | :-- | :-- |
| Sends a login or error page with status 200 | Stays | `refused` |
| Sends an empty file, broken JSON or another shape | Stays | `refused` |
| Lost more than half of its rows | Stays | `refused`, until you pass `--force` |
| Is down or hangs | Stays | A warning |
| Changed, and you edited the file here | Stays | `protected`, until you pass `--force` |

A locked path can never point outside your project or into `.git`, also not through a link. Whitespace, the
order of JSON keys and line endings are not changes.

## Commands

Every command starts with `npx github:Anomo1/freshlock`.

| Command | |
| :-- | :-- |
| `init` | Find data files and their sources. `--github` also adds the workflow |
| `add <file> <url>` | Lock a file to its source and bring it up to date. Links to files on GitHub work as they are |
| `check` | Compare every file with its lock and its source |
| `update [file...]` | Take what changed. `--dry-run` only shows it |

| Option | |
| :-- | :-- |
| `--max-age 30d` | `add`: how long a file may go without being confirmed. Also `12h`, `2w` |
| `--strict` | `check`: fail on any difference, also within max-age |
| `--offline` | `check`: do not use the network |
| `--force` | `add`, `update`: accept a suspicious download, overwrite edits |
| `--json` | `check`, `update`: print the result as JSON |

| `check` says | Meaning | Fails |
| :-- | :-- | :-: |
| `fresh` | Same as the source, however old | |
| `drift` | The source changed | with `--strict` |
| `unverified` | The source gave no usable answer | with `--strict` |
| `stale` | Changed or not confirmed, for longer than max-age | yes |
| `modified` | The file was edited here | yes |
| `missing` | The file is gone | yes |

## In GitHub Actions

`init --github` writes this for you:

```yaml
jobs:
  check: # on push and pull request
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Anomo1/freshlock@v0

  update: # every Monday
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
      - uses: Anomo1/freshlock@v0
        with:
          mode: pull-request
```

There is one pull request at a time. It is updated when the source changes again, and closed when nothing is
left to change. GitHub does not start other workflows on a pull request made with the default token. Pass your
own as `token` if you need that. All inputs are in [action.yml](action.yml).

## The lock file

`data.lock` is plain JSON, made to be read in a review:

```json
{
  "version": 1,
  "datasets": {
    "data/countries.json": {
      "source": "https://raw.githubusercontent.com/mledoze/countries/master/countries.json",
      "integrity": "sha256-2bb85e31…",
      "fetchedAt": "2026-12-16T12:00:00.000Z",
      "maxAge": "30d",
      "normalize": "json"
    }
  }
}
```

`normalize` is `json`, `csv` or `bytes`, and follows from the file name. Lock files from version 0.1 keep working.

## Questions

### How do I keep a vendored JSON or CSV file up to date?

Lock the file to the address it came from with freshlock add, then let the Freshlock GitHub Action compare it every week. When the source changes, it opens a pull request that names the rows that changed.

### How can CI tell me that a data file in my repo is stale?

freshlock check compares each locked file with its source. Set --max-age 30d on files that may never be older than that: the check fails when such a file differs from its source and was not confirmed in time.

### Can Dependabot or Renovate update data files?

Dependabot updates packages and actions, not loose JSON or CSV files. Renovate can follow versions with a custom manager that you write yourself. Freshlock needs no version: it compares the content.

### What if the source sends an error page or half a file?

The file in your repo stays as it is and the job tells you. Freshlock refuses web pages, empty answers, invalid JSON, a changed shape, and files that lost more than half of their rows.

### What if I edited the file myself?

Freshlock never overwrites an edit unless you pass --force. freshlock check reports the edit, so it cannot go unnoticed.

### Does a source that is offline break my build?

No. It is a warning until the max-age you chose has passed. Without a max-age it stays a warning.

### When should I use something else?

- For data too large for Git: [DVC](https://dvc.org).
- To copy whole folders from other repositories: [vendir](https://carvel.dev/vendir/).
- If you change the data after you copy it, Freshlock can tell you that the source moved, but it cannot merge
  the two.

## Help out

Do you know a data file that many projects copy? Add it to [registry.ts](src/registry.ts), so `init` finds it for
everyone. [CONTRIBUTING.md](CONTRIBUTING.md) explains how. Changes are in the [changelog](CHANGELOG.md).

[MIT](LICENSE)
