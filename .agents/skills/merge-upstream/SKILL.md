---
name: merge-upstream
description: Merge upstream T3 Code into Rudy, or port one change from it. Sorts every incoming change against the decisions in FORK.md before merging, asks the maintainer about collisions, and reports what was taken, adapted and skipped. Also use to remove a feature that came from upstream, to record a new fork decision, or when something removed (T3 icons, Connect, analytics) is back in Rudy.
---

# Merge upstream

[FORK.md](../../../FORK.md) holds the maintainer's decisions. The
[sync runbook](../../../docs/operations/07_upstream-sync.md) holds the merge
commands. This skill is the judgment between them: most unwanted changes arrive
in new files, which never conflict, so a merge without conflicts proves nothing.

## 1. Sort the changes before merging

Read FORK.md in full. Fetch as the runbook says, then list what is coming:

```sh
base=$(git merge-base HEAD upstream/main)
git log --first-parent --format='%h %s' $base..upstream/main
git diff --no-renames --name-only --diff-filter=A $base upstream/main -- ':!.repos'
```

Read the diff of each change that does any of these. The titles do not say so:

- is a `feat`, a redesign, or adds a route, a settings page, a sidebar or title
  bar control, or a notice
- adds an image, icon, font, video or compiled asset. Open the image and look at
  it. Render a compiled one (`Assets.car`, `.icns`) first
- draws a logo in code, or adds the T3 name, a `t3.codes` address, `~/.t3` or
  `t3code://`
- calls a new outside host, or adds a dependency that does
- adds motion to the web or desktop interface
- touches a file or area that a FORK.md section names
- adds a database migration

Give each of them one result, with the FORK.md section or rule behind it:

| Result | When                                                           |
| ------ | -------------------------------------------------------------- |
| Take   | It collides with nothing.                                      |
| Adapt  | Rudy wants the behavior, but in its own structure or look.     |
| Skip   | A decision removed it, or the bug cannot happen in Rudy.       |
| Ask    | FORK.md does not settle it, or the change breaks two sections. |

The remaining fixes and performance changes are Take, without a list.

Rudy is a delivery tool: a recap, share card, badge, streak or seasonal extra is
Skip, under Novelty features in FORK.md. Any other feature that needs many
adaptations is Ask, not Adapt. A merge once took Wrapped 2026 as "a new feature,
sends nothing", although it was a novelty built on the T3 mark and on motion.

Show the maintainer the Adapt, Skip and Ask rows and ask everything in one go,
each with a recommendation. Wait for the answers to the Ask rows before you
merge. With no Ask rows, continue.

## 2. Merge

Follow the runbook. Give every subagent that resolves conflicts FORK.md and the
sorted list.

## 3. Check the result

`vp run fork:check` finds what FORK.md can describe as a path, a pattern or a
copied file. It cannot see a removed feature that returned under a new name, so
go through the Skip and Adapt rows and confirm each in the merged tree.

When the desktop build or an icon changed, build the app and look at the icon in
the Dock and Finder. A development run does not use the packaged icon.

Write the answers from step 1 into FORK.md in the same merge.

## Removing a feature

Do this for a Skip that is already in the tree, or when the maintainer drops a
feature.

1. Find the commits that brought it in
   (`git log --format='%h %s' -- <one of its files>`) and read
   `git show --stat` of each. That is the list of everything it touched,
   including the callers in shared files.
2. Delete its files, then its callers: routes, commands, shortcuts, settings,
   RPC methods, MCP tools, notices, docs, tests, scenarios, package exports and
   dependencies. Leave no disabled stub.
3. Keep whatever stored data still needs: never edit or delete a migration that
   has run, and keep old saved settings and events readable.
4. Run `vp i`, `vp run knip:check` for what is now unused, and
   `vp run i18n:generate`.
5. Add a FORK.md section with the date, the decision, the reason, the
   **On merge** line and the blocks that catch its return. Prefer the feature's
   folder in `removed` to single files, and add a `forbidden` name that its
   callers would have to use.
6. Prove the blocks work: put one removed file back, see `vp run fork:check`
   fail, and remove it again.
