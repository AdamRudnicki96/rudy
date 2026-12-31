# Fork decisions

What Rudy does differently from upstream T3 Code, and what to do about it when upstream is merged. The maintainer already made these decisions. During a merge, apply them; do not re-argue them, and do not guess at anything this file leaves open.

The `merge-upstream` skill sorts incoming changes against this file before a merge. The commands are in the [sync runbook](docs/operations/07_upstream-sync.md).

## How to decide

Take the first rule that fits:

1. **A decision below covers it.** Do what its **On merge** line says, even if upstream's version looks better or newer.
2. **It is not visible to the user** (server, providers, contracts, performance, security, tests, dependencies). Take upstream.
3. **It is a bug fix in code Rudy rewrote.** Keep Rudy's structure and carry the fixed behavior over. If the bug cannot happen in Rudy's version, skip it and list it in the merge report.
4. **It is a new feature that helps people get work done, and it does not touch a decision below.** Take it, in Rudy's look: no motion, Rudy's components and themes.
5. **Anything else**, such as an upstream redesign of a screen Rudy also changed, or a new feature that sends data somewhere. Stop and ask the maintainer. Put the answer here in the same merge.

Never settle a conflict by taking one whole side of a file because it is quicker. Never bring back something listed as removed because a test, import or type wants it: fix the test, import or type.

End every merge with a report: what was kept from Rudy, what was skipped from upstream and why, and which questions were asked.

## How this file is enforced

`vp run fork:check` reads the code blocks in this file and fails if something removed is back. CI runs it. `vp run fork:check --fix` deletes the removed files; code matches need a person or an agent.

- A `removed` block lists git pathspecs that must match no tracked file. A line starting with `:!` is an exception.
- A `forbidden` block lists `regular expression :: pathspecs` that must match no line.
- An `owned` block lists pathspecs of files Rudy has its own version of. None may be a copy of a file in the last merged upstream commit. This is how artwork is checked, since nothing can search it for text. It needs that commit, so it runs during a merge and before a push, but CI's shallow checkout skips it.

When the maintainer makes a new decision that differs from upstream, add a section with the date, the decision, the reason and the **On merge** line. When a decision is reversed, delete its section.

---

## Removed from Rudy

### Rudy Connect (T3 Connect)

_2026-12-21._ No relay, account sign-in (Clerk), managed tunnels, public webhook URLs, mobile push through the relay, or guest share links. People reach a server directly, over the local network, Tailscale or SSH. Reason: a smaller app with no hosted service or account behind it.

**On merge:** delete the files that come back and drop every new caller, setting, doc, test and dependency. If an upstream feature works only through the relay, skip it. If it works both ways, keep the direct way. Direct pairing, server-to-server links, `connect-agent` (MCP sign-in) and webhooks on a server's own address are not Connect: keep them and take upstream's changes. The `relay:*` permission names and the old saved-connection format stay, because stored data still contains them.

```removed
infra/relay
apps/web/src/cloud
apps/web/src/components/cloud
apps/web/src/components/clerk
apps/web/src/components/guest
apps/server/src/relay
apps/server/src/guest
apps/mobile/src/features/cloud
apps/mobile/src/features/agent-awareness
apps/mobile/modules/t3-agent-notifications
apps/mobile-nitro/Modules/T3Clerk
apps/mobile-nitro/src/cloud
packages/client-runtime/src/relay
.github/workflows/*relay*
```

```forbidden
@clerk/|T3CODE_CLERK_|T3CODE_RELAY_URL :: .
[Cc]loudflared :: .
[Mm]anagedRelay|ManagedEndpoint :: apps packages scripts
(T3|Rudy) Connect\b :: apps/*/src/i18n/translations docs/user README.md
```

### Analytics, feedback reports, relay traces and crash reports

_2026-12-02._ Rudy sends nothing about the user or their work to its makers. Reason: privacy.

**On merge:** delete the files and every new call into them, including tool-failure telemetry and any new event. Do not leave a disabled stub. Local diagnostics and traces the user sends to their own OpenTelemetry endpoint are fine. An upstream feature that reports to a new outside service is rule 5: ask.

```removed
apps/server/src/telemetry
apps/server/src/feedback
apps/server/src/cli/feedback.ts
apps/server/src/mcp/ToolFailures*
apps/server/src/mcp/toolkits/feedback
apps/mobile/src/features/observability/observe.ts
packages/shared/src/telemetryId*
packages/shared/src/relayTracing*
packages/client-runtime/src/feedbackRequest.ts
evals/mcp-tool-use/cases/agent-feedback.ndjson
docs/user/telemetry.md
docs/internals/08_product-analytics.md
```

```forbidden
AnalyticsService|posthog-(js|node)|FeedbackService|FeedbackReport|FeedbackRequestCard :: apps packages
@sentry/|expo-observe|relayTracing :: apps packages pnpm-workspace.yaml
```

### Languages other than English

_2026-12-09._ Rudy ships English only, with no language picker.

**On merge:** delete other catalogs, the language pickers and the scenarios that switch language. Keep upstream's translation calls in the code (`gt`, `msg`, `<T>`) and regenerate `en.json`; never edit it by hand.

```removed
apps/*/src/i18n/translations/*.json
:!apps/*/src/i18n/translations/en.json
apps/mobile/src/features/settings/SettingsLanguageRouteScreen.tsx
scripts/scenarios/*follows*language*
```

```forbidden
getByLabel\("Language" :: scripts/scenarios
```

### Interface motion

_2026-12-10._ Nothing in the web or desktop interface animates: panels, menus, dialogs, hovers and scrolling change at once. There is no setting for it. Only activity indicators move, and only while the system allows motion.

**On merge:** take the feature, drop its transitions, enter and exit animations, smooth scrolling and animation settings. Upstream fixes to animation code are skipped with it. The rule for indicators is in [web UI](docs/internals/10_web-ui.md).

```removed
apps/web/src/panelAnimations.ts
apps/web/src/components/AnimatedHeight.tsx
apps/web/src/components/Sidebar.motion*
apps/web/src/components/chat/draftHeroTransition*
apps/web/src/components/chat/useComposerRestingTransition.ts
apps/web/src/components/chat/useDraftHeroLayoutTransition.ts
apps/web/src/components/settings/PanelAnimationsPreview.tsx
apps/web/src/lib/snapShotAnimation.ts
apps/desktop/src/snapShot/SnapShotTransition.ts
```

### Novelty features

_2026-12-31._ Rudy is a delivery tool. A feature has to help someone get work done. Yearly recaps, share cards, badges, streaks, rankings against other people and seasonal extras do not. The first one removed is Wrapped 2026, along with the tracking of which sessions Rudy ran, which only Wrapped read.

**On merge:** skip them whole: pages, sidebar entries, commands, notices, server methods and any data collected only for them. No need to ask. Usage and its limits are not novelties: keep them and take upstream's changes. If it is unclear which one a feature is, ask.

```removed
apps/web/src/components/wrapped
apps/web/src/routes/wrapped.tsx
apps/server/src/wrapped
apps/mobile/src/features/wrapped
apps/mobile-nitro/src/features/wrapped
apps/*/src/state/wrapped*
packages/client-runtime/src/state/wrapped*
packages/contracts/src/wrapped*
packages/shared/src/wrapped*
scripts/generate-mobile-wrapped.ts
```

```forbidden
Wrapped 20[0-9][0-9]|WrappedHistory|t3CostUsd :: apps packages scripts docs/user
```

### Hold-to-quit

_2026-12-08._ Quitting asks in a dialog, only while local agents are working, and lists them.

**On merge:** drop upstream's hold-to-quit toast and overlay. Changes to what counts as "working" are worth carrying over to the dialog.

```removed
apps/desktop/src/window/QuitHold*
apps/web/src/components/QuitHoldOverlay.tsx
```

---

## Kept different

### Name and app identity

_2026-12-07._ The product is Rudy, and it installs beside T3 Code with its own bundle id, URL scheme and data folder (`~/.rudy`), all from `APP_IDENTITY` in `packages/shared/src/appIdentity.ts`. Package names, the `t3` command, `t3.json` and `T3CODE_*` keep upstream's names so merges stay possible.

**On merge:** never rename by hand. `scripts/rebrand.ts` does it, and lists what stays T3. New upstream code that spells out `~/.t3`, `t3code://` or a T3 Code bundle id must read `APP_IDENTITY` instead.

```forbidden
T3 Code :: apps/*/src/i18n/translations docs/user
```

### App icon and logo

_2026-12-05, checks added 2026-12-31._ Every app icon, favicon and logo is Rudy's face, never the T3 mark. The 2026-12-30 merge shipped a T3 icon on macOS 26 and newer: upstream had added a compiled icon, `Assets.car`, as a new file, so nothing conflicted.

**On merge:** keep Rudy's artwork. When upstream adds an icon in a new format or place, take the code and make the file from Rudy's sources, as the [icon guide](assets/README.md) describes. Look at every image upstream adds, and at code that draws the T3 mark, before you accept it.

```forbidden
T3_WORDMARK_PATH|t3WordmarkPath :: apps packages
```

```owned
assets
:!assets/README.md
:!assets/*/app-icon.icon/Assets/background.svg
:!assets/*/app-icon.icon/Assets/cloud-*.svg
apps/web/public/*.png
apps/web/public/*.ico
apps/desktop/resources
```

### Branch names

_2026-12-21._ New worktree and pull request branches start with `rudy/`. `t3/` and `t3code/` are still recognized, and existing branches are not renamed.

**On merge:** keep `rudy/` as the only prefix for new branches. The exception is a thread moved to another server, which still uses `t3code/moved/` so that older servers accept it.

### Sidebar: project rail and conversation list

_2026-12-09, rebuilt 2026-12-18 and 2026-12-30._ Rudy replaced upstream's sidebar with one design: a rail of projects, and beside it one list of conversations. There are no layout modes or Labs options for it. A project is one entry, whichever machines it is on.

- Rows are one line. State is an icon with a tooltip, never a word or a colored heading.
- The list sorts by what needs the user first. There is no other sort, and no manual order except among pinned rows.
- Snoozed and settled conversations are filters in the strip above the list, not sections in it. A settled row looks like any other row, without an icon, and more load on scroll. Tags come first there, so that loading more never pushes them away.
- Each conversation shows one state, the first that fits: answer, fix, merge, read, running, pinned, idle.

**On merge:** keep Rudy's files. Do not bring back upstream's rows, "Boring sidebar", row layout settings, scope menu or drag ordering. Carry over fixes to behavior: thread actions, keyboard, accessibility, performance.

```removed
apps/web/src/components/Sidebar.drag*
apps/web/src/components/settings/SidebarRowLayoutRow.tsx
apps/web/src/components/sidebar/SidebarDraftBlock*
apps/web/src/components/sidebar/SidebarListMarkers.tsx
apps/web/src/components/sidebar/SidebarProjectScopeMenu.tsx
apps/web/src/components/sidebar/SidebarThreadGroup.tsx
apps/web/src/components/sidebar/SidebarThreadHeader.tsx
apps/web/src/components/sidebar/SidebarThreadRow.tsx
apps/web/src/components/sidebar/sidebarRowLayout.ts
```

### Conversation groups

_2026-12-18, changed 2026-12-30._ Groups are labels that only the user makes, and they are always on. The web and desktop apps call them tags and list them like Slack channels. Putting a conversation in a group changes nothing else about it.

- A group belongs to one project. The same name in two projects is two groups.
- The server never makes groups out of the names old threads carry.
- A group with no open conversation is hidden, except one just added.

**On merge:** drop anything that creates or fills groups automatically (for agents, forks or subagents), and anything that changes a conversation because of its group. Upstream #51402, which snoozes a thread added to a snoozed group, was removed on purpose.

```removed
apps/server/src/mcp/spawnGroup.ts
apps/server/src/orchestration-v2/threadGroups*
apps/web/src/components/ThreadGroupDialog.tsx
apps/web/src/lib/draftThreadGroup.ts
```

### Workspace layout

_2026-12-10 to 2026-12-18._ The window is a frame holding rounded areas. Files, changes, chat and their headers share one surface; only the preview, diffs and terminals are darker cards. The terminal docks in the middle, under the chat, and the right panel runs the full height. Files and diffs open beside the chat. Each panel's toggle sits in the corner the panel opens from. The title bar shows only the search, with no logo, project, branch or status bar.

**On merge:** in `ChatView`, `DiffPanel`, `ThreadTerminalDrawer`, `FileBrowserPanel`, `FilePreviewPanel` and `rightPanelStore`, keep Rudy's layout and carry over upstream's behavior and performance changes one by one.

### Terminals

_2026-12-10._ Terminal panes have tabs that can be renamed and dragged between splits. Mod+T opens a tab while a terminal has focus.

**On merge:** keep the tab model. Take upstream's terminal engine, input, search and link fixes.

### Look of controls

_2026-12-10 to 2026-12-13._

- Two themes, Rudy light and Rudy dark, in OKLCH. All text has at least 4.5:1 contrast, and nothing fades text with opacity.
- Clickable controls show the hand cursor. Secondary dialog buttons have a border. Checkbox borders are clearly visible in both themes.
- Dialogs have no backdrop, can be dragged, and close on an outside click. Confirmations name the action on the button.
- Right-click opens Rudy's own menu on desktop too, not the native one.

**On merge:** keep Rudy's tokens and `components/ui`. A new upstream variant or component is fine once it uses Rudy's tokens. Never take upstream's palette values.

### Shortcuts

_2026-12-09._ Mod+digit opens a project. Ctrl+digit opens a thread.

**On merge:** keep both. If upstream gives a new command one of these keys, or Mod+T in a terminal, ask.

### Project MCP servers

_2026-12-08._ MCP servers declared in a repository's `t3.json` run only after a person approves them.

**On merge:** keep the approval. Never let upstream code start them without it.

---

## Handled in a special way

### Mobile

Web and desktop are the product. The mobile apps are not worked on, but they must keep passing the type check.

**On merge:** take upstream's mobile changes as they are, apart from anything removed above. Do not design, build or test mobile screens.

### Database migrations

Databases in use have already recorded Rudy's migration numbers, starting with 134.

**On merge:** never renumber or edit a Rudy migration. If upstream uses the same number, move upstream's files, entries and long-migration tags up. Do the same for upstream migrations taken in earlier merges: match them by name, not by number, so none is added twice.

### CI

_2026-12-07._ Jobs run on GitHub's own runners, not Blacksmith. Workflows Rudy does not need are turned off in the repository settings rather than deleted. The list is in the [CI notes](docs/operations/06_ci.md).

**On merge:** keep the GitHub runner names and Rudy's longer time limits. Take the rest.

```forbidden
runs-on: *blacksmith :: .github/workflows :!.github/workflows/mobile-*
```

_2026-12-30._ Both Ghostty build scripts apply [our patches](native/libghostty-vt/patches/README.md) to the pinned checkout, because Zig crashes on it from an empty cache.

**On merge:** keep the patch step. Drop a patch once the new Ghostty pin builds without it.

### Dependencies

**On merge:** take upstream's `pnpm-lock.yaml`, then run `vp i` so it drops what Rudy removed. Keep Rudy's newer version of a package only where Rudy's code needs it, as with `@pierre/trees`.
