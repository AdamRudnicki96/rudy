# Syncing upstream T3 Code

Rudy takes upstream as one merge commit, never a rebase: replaying the fork's rename over hundreds of upstream commits conflicts at every step.

Upstream keeps adding copy with its own product name, so the rename is a script that runs after every merge, not a diff we carry. `scripts/rebrand.ts` lists what stays T3 on purpose (legal pages, the Codex originator, legacy profile names); add to it rather than hand-editing renamed lines.

## Steps

1. Fetch upstream without touching the shared git config: `git fetch --no-tags https://github.com/pingdotgg/t3code.git main:refs/remotes/upstream/main`. Git needs to run outside the agent sandbox, which blocks paths named `secrets/`.
2. `git -c merge.conflictStyle=diff3 merge --no-commit --no-ff upstream/main`.
3. For each conflict, run `rebrandText` from the script on the base and upstream stages and merge again with `git merge-file`. Conflicts that only came from the rename disappear. Take `pnpm-lock.yaml` from upstream and drop upstream's translation catalogs (`*/i18n/translations/*.json` other than `en.json`): Rudy ships English only.
4. Resolve the rest by these rules: Rudy's app identity (`APP_IDENTITY`, `~/.rudy`) stays; the privacy removals stay removed (product analytics, agent feedback, relay trace export, mobile crash reports), including new upstream calls into them; T3 Connect stays removed (the relay in `infra/relay`, Clerk sign-in, managed tunnels, mobile push through the relay, and guest links, which only worked over the tunnel), so delete the files a merge brings back and drop new calls into them; the quit dialog replaces upstream's hold-to-quit toast. Everything else follows upstream, including the tests upstream deletes. If upstream migrations collide with Rudy's numbers, keep Rudy's number (shipped databases record it) and renumber upstream's files, entries, and long-migration tags up by the overlap.
5. `node scripts/rebrand.ts source`, then `vp i`.
6. `vp run i18n:generate` in `apps/web`, `apps/mobile` and `apps/desktop` regenerates the English catalogs. Translation keys are hashes of the English text, so renamed strings get new keys. `node scripts/rebrand.ts translations HEAD upstream/main` copies each translation to its renamed key.
7. Typecheck everything (`vp run typecheck`) and grep for the removed privacy and T3 Connect modules (`clerk`, `relay`, `T3 Connect`) before committing.
