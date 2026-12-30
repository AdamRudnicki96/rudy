# Project configuration (`t3.json`) and actions

Check a `t3.json` file into your repository root to share project actions (setup, dev, test, and cleanup scripts), worktree defaults, icons, MCP servers, and multi-repo settings with everyone opening the repo in Rudy.

## Inheritance order

Settings that `t3.json` can declare resolve in this order (first non-inherited value wins):

1. **Project override** in Settings
2. **Environment setting** in Settings
3. **`t3.json`** in the repository
4. **Built-in default**

## Schema reference

Add `"$schema": "https://t3.codes/schema/t3.json"` for editor autocomplete and validation:

```json
{
  "$schema": "https://t3.codes/schema/t3.json",
  "iconPath": "assets/logo.svg",
  "defaultThreadEnvMode": "worktree",
  "worktreeSubmodules": "top-level",
  "worktreeSparsePatternsPath": ".t3/sparse-checkout",
  "ignoreRepositories": ["vendor/big"],
  "scripts": [
    {
      "name": "Setup",
      "command": "pnpm install",
      "icon": "configure",
      "runOnWorktreeCreate": true,
      "async": false
    },
    {
      "name": "Dev",
      "command": "pnpm dev",
      "icon": "play",
      "previewUrl": "http://localhost:3000",
      "autoOpenPreview": true,
      "stopOnSettle": true
    },
    {
      "name": "Clean",
      "command": "cargo clean",
      "icon": "build",
      "runOnSettle": true
    }
  ]
}
```

### Top-level fields

| Field                        | Values / Description                                                                                                                                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `iconPath`                   | Workspace-relative path to a project icon (checked before auto-detected icons).                                                                                                               |
| `defaultThreadEnvMode`       | `"local"` or `"worktree"` — default workspace mode for new threads.                                                                                                                           |
| `worktreeSubmodules`         | `"recursive"` (default), `"top-level"`, or `"none"`.                                                                                                                                          |
| `worktreeSparsePatternsPath` | Repo-relative path to a Git sparse-checkout pattern file (non-cone syntax; Git 2.35+).                                                                                                        |
| `ignoreRepositories`         | Repo-relative paths to exclude in [multi-repo projects](./multi-repo-projects.md).                                                                                                            |
| `worktreeLayout`             | Custom `{ "create": "...", "remove": "..." }` commands for multi-repo or custom worktrees (requires approval; see [Custom worktree layout](./multi-repo-projects.md#custom-worktree-layout)). |
| `scripts`                    | Up to 50 project actions (see below).                                                                                                                                                         |
| `mcpServers`                 | Up to 50 MCP servers for the project's agents (requires approval; see [MCP servers](#mcp-servers-mcpservers)).                                                                                |

## Project actions (`scripts`)

Import `t3.json` scripts or define local actions in **Settings → Projects → Actions** (run them from the thread details panel, command palette, or [keybindings](./keybindings.md) via `script.<id>.run`).

| Field                 | Description                                                                                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                | Display name in the actions menu.                                                                                                                                                             |
| `command`             | Shell command run in a T3 terminal at the project root.                                                                                                                                       |
| `icon`                | `"play"` (default), `"test"`, `"lint"`, `"configure"`, `"build"`, or `"debug"`.                                                                                                               |
| `runOnWorktreeCreate` | Runs automatically when a new worktree is created. Skipped for agent-initiated worktrees below **Full access**.                                                                               |
| `async`               | For `runOnWorktreeCreate` only: `true` (default) starts the agent immediately; `false` waits for the script to finish first.                                                                  |
| `stopOnSettle`        | Stops this action's terminal and child processes when its thread settles.                                                                                                                     |
| `runOnSettle`         | Runs in the thread's worktree whenever the thread settles (skipped in main checkouts). Settle scripts run one at a time across the server. Terminal closes on success, stays open on failure. |
| `previewUrl`          | Opens this URL in the in-app browser when the script runs (desktop only).                                                                                                                     |
| `autoOpenPreview`     | Automatically opens the browser panel at `previewUrl` on script start.                                                                                                                        |

A project can have one `runOnWorktreeCreate` action and one `runOnSettle` action. Saving or importing another one in Settings moves the role to it. To run several commands at either point, combine them in one action.

> Note: In multi-repo projects, only the project folder's `t3.json` is read—nested repo `t3.json` files are ignored.

## MCP servers (`mcpServers`)

Declare MCP servers once in the repository and every agent Rudy starts in the project gets them, on every machine that opens it, without separate `.mcp.json`, `.cursor/mcp.json` or OpenCode configs. The format is the one [Settings → Tools](./tools.md#mcp-servers) uses:

```json
{
  "mcpServers": {
    "playwright": { "command": "npx", "args": ["@playwright/mcp@latest"] },
    "github": {
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": { "Authorization": "Bearer ${GITHUB_TOKEN}" }
    }
  }
}
```

`t3.json` is committed, so it never holds a secret. Rudy refuses the file when an `Authorization`, `Proxy-Authorization`, `X-Api-Key`, `Api-Key` or `Cookie` header, or an `oauth.clientSecret`, isn't an environment variable reference such as `${GITHUB_TOKEN}` (with no `:-default`). Each machine fills in variables from its own environment when an agent session starts.

**Approval.** A repository's servers run commands and reach addresses with your permissions, so none reaches an agent until you approve it on that environment. When you start a thread in the project, Rudy shows the servers that need a decision: **Approve and continue**, **Continue without** (decline, and don't ask again), or **Cancel**. Review, approve or revoke them any time in **Settings → Projects**. An approval covers the server's config exactly as written: when a command, argument, address, header or variable changes in `t3.json`, the server is left out again until you approve the new version. Threads that start without a person, such as scheduled tasks, get only servers already approved.

**Overriding.** A server of the same name in Settings, the environment's or the project's, replaces the `t3.json` one. To switch a `t3.json` server off in one project, ask an agent to, or add `"<name>": { "enabled": false }` to the project's `projectSettingsOverrides` (see [MCP servers and skills](./tools.md#per-project)). `"enabled": false` in `t3.json` ships it switched off for everyone.
