# Syncing upstream T3 Code

Rudy takes upstream as one merge commit, never a rebase: replaying the fork's rename over hundreds of upstream commits conflicts at every step.

Upstream keeps adding copy with its own product name, so the rename is a script that runs after every merge, not a diff we carry. `scripts/rebrand.ts` lists what stays T3 on purpose (legal pages, the Codex originator, legacy profile names); add to it rather than hand-editing renamed lines.

## Steps

1. Fetch upstream without touching the shared git config: `git fetch --no-tags https://github.com/pingdotgg/t3code.git main:refs/remotes/upstream/main`. Git needs to run outside the agent sandbox, which blocks paths named `secrets/`.
2. `git -c merge.conflictStyle=diff3 merge --no-commit --no-ff upstream/main`.
3. For each conflict, run `rebrandText` from the script on the base and upstream stages and merge again with `git merge-file`. Conflicts that only came from the rename disappear. Take `pnpm-lock.yaml` from upstream and drop upstream's translation catalogs (`*/i18n/translations/*.json` other than `en.json`): Rudy ships English only.
4. Run `vp run fork:check --fix`, which deletes the files Rudy removed on purpose. Resolve the rest by [FORK.md](../../FORK.md): read it in full first, and give every subagent that resolves conflicts the same instruction. It decides what Rudy keeps, what follows upstream, and when to ask the maintainer.
5. `node scripts/rebrand.ts source`, then `vp i`.
6. `vp run i18n:generate` in `apps/web`, `apps/mobile` and `apps/desktop` regenerates the English catalogs. Translation keys are hashes of the English text, so renamed strings get new keys. `node scripts/rebrand.ts translations HEAD upstream/main` copies each translation to its renamed key.
7. Run `vp run fork:check` until it passes, then typecheck everything (`vp run check`). A clean merge can still bring back a removed feature through new files, which never conflict, so also read the list of files upstream added (`git diff --cached --name-only --diff-filter=A`) against FORK.md.
8. Record new answers from the maintainer in FORK.md in the same merge, and put the merge report FORK.md asks for in the commit message.
