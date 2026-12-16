# Design notes

## The job
Copied data files go wrong in silence. Freshlock makes the change visible, and makes taking it safe.

## Parts

| File | Job |
| :-- | :-- |
| `src/examine.ts` | Looks at one file, its lock and its source. Every command starts here |
| `src/guard.ts` | Decides if a download may replace the data |
| `src/status.ts` | Turns that into one word for `check` |
| `src/table.ts`, `src/diff.ts` | Read two versions as rows, entries or lines, and name what changed |
| `src/normalize.ts` | Hashes that ignore differences without meaning |
| `src/lockfile.ts` | Reads and writes `data.lock`, keeps paths inside the project |
| `src/discover.ts`, `src/registry.ts` | Find where a file may have come from |
| `src/action.ts`, `src/report.ts` | The GitHub Action and the text of its pull request |

## Choices

**Agreement counts, not age.** A five-year-old file that equals its source is fine. A build that fails on it
teaches people to remove the check. Age only limits how long a difference, or silence, may last.

**A 200 is not proof.** Servers answer 200 with login pages and half files. So the shape, the columns and the
number of rows are compared with the file that is already there. The limits are loose on purpose: a person reads the pull request.

**The pull request is the state.** The action keeps no data of its own. Each run works out what is true today and
makes the one open pull request say that, or closes it.

**Dates are renewed at half of max-age.** Otherwise a file that never changed would fail the build on the day
its source does. Files without max-age never cause a pull request for a date.

**Everything that comes in is hostile.** A lock file can arrive in a pull request and a source can be taken over. Paths
are followed through links before they are trusted, text is cleaned before it is printed, workflow commands are
switched off while it is, and a command to copy is only shown if no shell can read it in another way.

**`dist/` is committed.** A GitHub Action runs from the repository itself, so nothing needs to be installed or built first.

## Look
Milk white `#f7f6f1`, cold blue `#12314a`, stamp pink `#f0356b`. Data goes off like milk: the logo is a carton with a date stamp.
