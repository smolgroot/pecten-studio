# Issue tracker: GitHub

All planned work is a story, and every story is a GitHub issue in
`smolgroot/pecten-studio`. Use the `gh` CLI. No work starts without a story.

## Stories

The goal is a studio that is to the GBA what Godot or Unity is to the PC: one place
where a game's content, objects, behaviour, play and debugging come together, with
the console's limits shown rather than discovered.

- **Title:** `US-NNN · Title`. The next ID is one above the highest in any open or
  closed issue (`gh issue list --state all --limit 500 --json title`).
- **Epic:** the issue's milestone (`E1 · …`). Its description introduces the epic.
- **Labels:** one `priority:` label, one `size:` label and a triage label.
- **Size of work:** a story is small enough to finish in one branch. If it is not,
  split it and give the parts their own IDs (`US-031a`, `US-031b`).
- **Dependencies:** native "blocked by" links, repeated in the **Depends on** line.
- **Design note:** `design/US-NNN.md`, written when the story is picked up.
- A new story is `needs-triage` until the author accepts it.

### State

| State | On the issue |
| --- | --- |
| Proposed | open, `needs-triage` until accepted, then `ready-for-agent` |
| Planned | open, has a design note |
| In progress | open, assigned |
| In review | open, `ready-for-human` |
| Blocked | open, has an open blocker, or a comment saying what it waits on |
| Done | closed as completed |
| Dropped | closed as not planned, `wontfix`, with a comment saying why |

### Priorities

| Label | Meaning |
| --- | --- |
| `priority:P0` | Needed for the studio to feel like an engine rather than a toolchain. Do these first. |
| `priority:P1` | Expected of any engine; a real game will miss it quickly. |
| `priority:P2` | Makes the studio pleasant and broad. |
| `priority:P3` | Nice to have, or waiting on something else. |

### Sizes

`size:S` a day or two, `size:M` up to a week, `size:L` more than a week (consider
splitting).

### Users

- **Author:** makes a game in the studio: art, levels, music, entity setup.
- **Programmer:** writes the game's Rust on agb and the runtime.
- **Player:** plays the ROM, on hardware, in an emulator, or in a browser.
- **Contributor:** works on the studio itself.
- **Agent:** a coding agent driving the CLI or MCP server for an author.

### Template

```md
**Depends on** —

**Touches** core, app, codegen, runtime, server, sample, docs

As a <user>, I want <capability>, so that <benefit>.

## Acceptance criteria
- [ ] Given <state>, when <action>, then <result>.

## Notes / open questions
```

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh issue create --blocked-by <n>,<n> ...` or `gh issue edit <child> --add-blocked-by <blocker>` (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Count open blockers**: `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by` (open blockers only; 0 means startable). `gh issue view <n> --json blockedBy` also lists closed blockers, so filter it: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: post the explanation with `gh issue comment <number> --body "..."`, then `gh issue close <number>`. On an already-closed issue, `gh issue close --comment` drops the comment and still exits 0.

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

File issues only into `smolgroot/pecten-studio`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number>`, then `gh pr view <number> --comments` (off a TTY, `--comments` prints only the comments, not the body), and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: see **Blocking** under Conventions.
- **Frontier query**: list the map's open sub-issues with no assignee and no open blocker, in map order; the first wins. `gh api --paginate repos/{owner}/{repo}/issues/<map>/sub_issues --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | "#\(.number) \(.title)"'`. Without sub-issues, read the children from the map's task list instead, and drop any with an assignee or an open issue in its `Blocked by` line.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
