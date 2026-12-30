<p align="center">
  <img src="./assets/prod/t3-black-web-icon-192x192.png" width="80" height="80" alt="Rudy logo" />
</p>

<h1 align="center">Rudy</h1>

<p align="center"><strong>Your Ginger Dev.</strong> The open-source control plane for coding agents.</p>

<p align="center">
  <a href="./docs/README.md">Docs</a> ·
  <a href="https://github.com/AdamRudnicki96/rudy/issues">Issues</a>
</p>

> **Rudy is an unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code).** It is not affiliated with, endorsed by, or supported by T3 Tools, Inc. "Rudy" is Polish for "ginger".

Rudy runs the coding agents on your machine and gives them one fast interface. Start a thread at your desk, then approve the next step from your phone.

It works with Claude Code, Codex, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, GitHub Copilot, and any [ACP](./docs/user/providers-acp.md) agent. If an agent is set up on your computer, Rudy can control it.

## What you get

- **Your subscriptions.** Rudy does not resell tokens. It drives the agents you are already signed in to.
- **Every agent in one place.** Change models in the middle of a thread. Let Claude hand a task to Codex.
- **Desktop, web, and phone.** One server, and every client shows the same threads.
- **Remote ready.** Run agents on any machine. Connect over your local network, Tailscale, or SSH. See [remote access](./docs/user/remote-access.md).
- **Git built in.** Each thread can work in its own worktree. Review the diff, then commit, push, and open a pull request with one button.
- **Fast.** Performance is a feature here. A dropped frame is a bug.

## Install

Rudy has no published builds yet. Build it from source with the [development runbook](./docs/operations/00_development.md#first-checkout).

The command-line server is still called `t3`, but it keeps its data in `~/.rudy`. The desktop app uses its own bundle id (`com.adamrudnicki96.rudy`), URL schemes (`rudy://`, `rudy-dev://`), and Electron profile, so it can run beside an installed T3 Code. Existing T3 Code data is not imported.

### Sign in to an agent

Rudy needs one agent that is installed and signed in. For example, install [Claude Code](https://claude.com/product/claude-code) and run `claude auth login`, or install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`.

[Provider setup](./docs/user/install.md#providers) has the steps for each agent.

## Documentation

- [Install and first run](./docs/user/install.md)
- [Remote access from a phone or another machine](./docs/user/remote-access.md)
- [Permission modes](./docs/user/permission-modes.md)
- [Source control](./docs/user/source-control.md)
- [Connect outside agents over MCP](./docs/user/outside-agents.md)
- [FAQ](./docs/user/faq.md)

[All docs](./docs/README.md) has the full list. The [architecture overview](./docs/internals/01_architecture.md) explains how it works.

## License

The source code in this repository is licensed under the [MIT License](./LICENSE). Rudy is built on T3 Code by T3 Tools, Inc., also MIT licensed.

## Trademarks

"T3 Code" and its logos are trademarks of T3 Tools, Inc. Rudy uses its own name, wordmark, and icons and does not claim any affiliation. See [TRADEMARK.md](./TRADEMARK.md) for upstream's trademark policy.
