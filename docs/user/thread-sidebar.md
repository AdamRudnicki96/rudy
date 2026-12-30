# Working with threads

Use a separate thread for each task. Choose **New worktree** when a task needs its own Git branch and working directory; threads sharing a checkout share its branch, so Rudy blocks branch switches while one is running.

## Filter the thread list

On web and desktop, open **Projects** beside Search. If you have multiple environments, expand **All environments** and uncheck the ones you want to hide. This also hides their drafts and search results. Check **All environments** to show everything again.

The app remembers your choices on this device. New environments appear by default. If you hide the last environment that contains your selected project, the filter switches to **All projects**. If you uncheck every environment, the app remembers the project and restores it when you select an environment that contains it.

## Start a thread

- **Web and desktop**: **New thread** (**+** beside the sidebar search) starts in the project selected in the [project rail](#project-rail), or in **Chat** as a scratch thread. On **Home**, it opens the project picker when you have multiple open projects; `Shift`-click to start in the current project. While you view a thread in a [group](#group-threads), the new thread starts in that group; a `#group` chip on the new thread lets you change or remove it. To reuse an existing worktree, choose **New thread in this worktree** from the branch toolbar.
- **Mobile**: **New thread** uses the current, filtered, or last-opened project. Disable **Settings → General → Use last project** to pick every time.
- **Defaults**: New threads inherit your last mode. See [how Rudy chooses the model](composer.md#custom-models-and-defaults).

### Start without a project

Threads don't require a project. Pick **No project** (or press `mod+alt+n` on web/desktop) to start a scratch thread in `~/.rudy/scratch/<date>-<slug>-<id>`.

- Deleting a scratch thread leaves its folder on disk.
- Git branch, worktree, and diff controls are hidden (and scratch threads are unavailable if your T3 data directory itself is inside a Git repo).
- Choose **Turn into project** from the thread menu to make the folder a project in place. To start a repository, choose **Initialize Git** in [Git actions](./source-control.md#show-git-actions).

### Start in the background and multi-model runs

- **Background start** (web/desktop): Press `Cmd+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) in a new thread to submit it and immediately open another draft with the same workspace mode and base branch.
- **Send and go to next** (web/desktop): Press the same shortcut in an existing idle thread to send and open the next thread in the list. After the last thread, it opens a new thread. If your send shortcut already requires `Cmd/Ctrl+Enter`, add `Shift`.
- **Same prompt, multiple models** (web/desktop, Git projects): `Shift`-click models in a new thread's model picker to select several. Sending starts a separate thread and worktree for each model.

## Move a thread on the same machine

Choose **Move to project…** from an idle thread's menu or the command palette. The thread keeps its conversation and link. The next message runs in the destination project folder. Files stay in the folder where you left them.

If a turn fails because its workspace folder is missing, T3 pauses sending and shows recovery options at the end of the conversation. If you restore the folder yourself, use **Check again** to re-enable sending.

- **Change project folder** opens the folder picker on the thread's machine. Threads that use the project folder pick up the new path. For a thread in a missing worktree, **Choose folder** changes that thread's workspace.
- **Continue without project** moves only this thread to an empty folder managed by Rudy. Use **Move to project…** when you want to attach it to a project again.

## Project rail

On web and desktop, a narrow rail on the left of the sidebar switches between projects. The sidebar then shows only that project's threads.

- **Home** at the top shows threads from every project. **Chat** at the bottom holds threads you started without a project.
- **Pinned projects** sit between them. Pin a project with the pin button in the **+** list, or right-click it in the rail, then drag it in the rail to change the order. The order is saved on each device.
- **Add or open a project**: Click **+** to add a project, or to pick one that is not pinned. It shows in the rail while it is selected.
- **Jump with the keyboard** (desktop): `mod+1` through `mod+9` open the pinned projects in rail order; hold `mod` to see each project's number. Thread jumps moved to `ctrl+1`–`ctrl+9` on macOS and `alt+1`–`alt+9` elsewhere. See [keybindings](./keybindings.md).
- **Badges**: A number counts threads waiting on you, in the colour of the most urgent one: amber for an approval or a usage limit, indigo for a question. Without one, a red dot means a thread failed, a green dot means a thread finished since you last looked, and a small blue dot means something is running.
- **Hover a project** to list the threads that need you. Click one to open it in that project.
- **Return where you left off**: Switching to a project reopens the thread you visited last there. Opening a thread from anywhere else, such as search or a notification, switches the rail to its project.

A project with checkouts on several machines is one item in the rail, and its threads from every machine are listed together. Checkouts are matched by their git remote, so a folder without one shows once per machine.

## Read the thread list

On web and desktop, the icon on the left of each thread shows what it needs from you:

| Icon                            | Meaning                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Pencil                          | A draft you have not sent                                                                                           |
| Amber shield or question bubble | The agent needs your permission or an answer                                                                        |
| Red                             | Something to fix: the run failed or hit a usage limit, or the PR has failed checks, conflicts, or requested changes |
| Green merge                     | The PR is ready to merge                                                                                            |
| Blue dot                        | The agent finished and you have not opened the result, or the thread woke from snooze                               |
| Grey spinner or dashed circle   | The agent is working or waits on background work, or the PR's checks are running                                    |
| Pin                             | Pinned, with nothing to do                                                                                          |
| None                            | Nothing to do                                                                                                       |

Each thread shows one icon, the most pressing one. A PR gets a red or green icon only after all its checks finish, and a draft PR gets none. Hover a thread for the reason in words, its PR, branch, and machine. The time on the right tells how long the thread has been in that state.

A finished thread keeps its blue dot and its place while you read it. Both change when you open another thread.

### Filter, sort, and search

- **Filter**: The icons above the search count the threads that need an answer, need a fix, are ready to merge, are unread, or are running. Click one to list only those threads; click more to combine them. The pull request icon lists threads whose PR has finished its checks and waits for you to merge or fix it. Click an icon again to turn it off.
- **Sort**: **Needs you first** (the default) lists drafts, then threads that need you with the longest wait on top, then running, pinned, and quiet threads. **Recent first** lists the latest activity on top. **Longest wait first** lists the oldest state on top.
- **Search**: Type to search all threads in the selected project, also snoozed and settled ones, by title, branch, PR, project, and messages. Filters that are on narrow the results. Type `#` and a name to list only the groups that start with it.

### Pin and arrange

- **Pin**: Right-click a thread and choose **Pin**. Pinned threads stay above the quiet ones. A pinned thread that needs you or is running moves up with the others and returns to its place later.
- **Reorder pins**: In **Needs you first**, drag a pinned thread onto another one. The order syncs across your devices. Other threads follow the sort order and cannot be arranged by hand. On mobile, use **Arrange threads** or **Move up / Move down** in the thread menu.
- **Drop files onto a thread** (web/desktop): Drag files from your computer onto a thread to open it and attach them to its composer.
- **Rename**: Double-click a thread or press `F2`. Choose **Regenerate title** from its menu for a new one, or customize title style in **Settings → Threads → Text generation → Thread title instructions** (global or per-project).
- **Undo** (web/desktop): After you unpin, settle, snooze, archive, or discard a draft, **Undo** shows at the bottom of the sidebar for 5 seconds (`mod+z`).
- **Resize or hide** (web/desktop): Drag the sidebar's right edge past its minimum width to hide it; hover the left window edge and click or drag the handle to bring it back.

On mobile, the list keeps its own sections. Running threads fold into **Working** and return to the top when they need you; turn that off under **Settings → General → Working section**.

## Group threads

A group keeps threads with a shared goal together, like a topic. One group can hold threads from different projects and machines, and a thread can be in one group. Only you make groups and choose what goes in them: a fork, or a thread an agent starts, has no group until you give it one or ask an agent to.

On web and desktop:

- **Make a group**: Click **# +** below the list and type a name. You can also hover a thread, click **#**, and type a new name. Names are lowercase with dashes, so `Code Review` becomes `code-review`.
- **Add, move, or remove a thread**: Hover it and click **#**, then pick a group or **Remove from**. Or drag it onto a group, out to the ungrouped threads, or onto **New group**. To move several at once, `Cmd`/`Ctrl`-click or `Shift`-click to select them first. You can group drafts too.
- **Start a thread in a group**: Click **+** on the group. It starts in the selected project, or on **Home** in the project of the group's newest thread. The draft is listed in the group before you send it.
- **Order groups**: Drag a group by its name. Ungrouped threads always come first.
- **Collapse a group**: Click its name. It then shows how many of its threads need you or are running, and the thread you have open stays visible. A bold name means something in the group needs you.
- **Rename or merge**: Hover the group and click the pencil. Give it another group's name to merge the two.
- **Delete**: Hover the group and click **×**. Its threads stay and become ungrouped. An empty group stays until you delete it.
- **Hide groups**: Click **#** beside the search to see one plain list, and again to bring the groups back.

Snoozed and settled threads leave the group's list for their own shelves, and return to the group when they wake or reopen.

**Ask an agent**: Agents can read each thread's group and add or remove threads, also on linked machines. Ask one to organize your threads, or schedule a task that keeps them organized.

On mobile, long press a thread and open **More** (iOS) or **More → Organize** (Android) to add it to a group or take it out. Rename, order, and delete groups on web or desktop. Threads on a machine with an older server cannot join a group until you update it.

## Settle, snooze, and archive

| Action      | When to use          | Effect                                                                                                                                         |
| ----------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Settle**  | Task is done for now | Moves to **Settled**; stays searchable; any new message reactivates it. Closes idle terminals (and stops actions with `stopOnSettle: true`).   |
| **Snooze**  | Defer until later    | Hides until wake time (thread keeps working in the background). Wakes early on approvals, questions, errors, or new messages.                  |
| **Archive** | Out of the way       | Leaves sidebar and search; lives in **Settings → Archive**. Refuses new messages (including from agents and scheduled tasks) until unarchived. |

On web and desktop, hover a thread to settle or snooze it. **Snoozed** and **Settled** are collapsed shelves at the bottom of the sidebar; click one to open it. Hover a thread there to wake or reopen it. The shelves hide while a filter is on.

> Tip: If a scheduled task targets a thread, settle it instead of archiving—archiving causes scheduled runs to fail.

### Settlement rules and hooks

- **Automatic settlement** runs even while your apps are closed. By default, the server settles a thread after 7 days of inactivity or when [its PR](#link-a-pull-request) merges or closes. Active work, pending questions or approvals, and background work the agent is waiting for block automatic settlement. Configure rules in **Settings → Threads** (per environment or **All environments**), including **Keep threads with a PR**. You can ask an agent to merge a PR and keep the thread open. With the built-in merge tool, that PR stays linked and its merge cannot settle the thread, even after a later wake. The inactivity rule still applies.
- **Per-thread override**: Click the thread's title above the chat → **Auto-settle behavior → Never** to exempt a single thread.
- **Drag-to-settle** (web/desktop): Press and drag down/up from a thread's **Settle**, **Un-settle**, or **Wake** button to act on a contiguous range (`Esc` cancels).
- **Offline settle/snooze**: Queues locally (**Pending** / **Waiting to sync**) and syncs on reconnect; remote changes take precedence if the thread changed in the meantime.
- **Worktree cleanup on settle**: Enable **Run in the thread's worktree when the thread settles** on a project action (or `"runOnSettle": true` in `t3.json`), e.g. `cargo clean`, to reclaim disk space automatically in worktree threads.

![Dragging down from one thread's Settle button selects the threads below it; releasing settles all of them and the Settled count goes up](./images/drag-to-settle.webp)

### Snooze options

Customize presets in **Settings → Threads → Snooze options** (durations like `3 hours` or times like `9:00 PM tomorrow`), or pick **Snooze → Custom…** for an exact date/time or duration. **Snooze → Indefinitely** keeps a thread snoozed until you wake it (it still wakes early on approvals, questions, errors, or new messages). Choose **Wake thread** to bring a thread back early.

## Link a pull request

The server automatically links open PRs matching an unsettled thread's branch. On web/desktop, right-click any PR link in a thread and choose **Link to thread** or **Unlink from thread** to override it.

Merging or closing a PR can settle the thread if you opened it there, checked it out there, or linked it yourself. This also applies to other PRs in the same stack. While any linked PR is open, merging or closing another PR cannot settle the thread.

An agent can also designate a PR for review when it launches a dedicated thread. That PR can settle the review thread even in a separate worktree. A fork keeps the PR link but loses the review designation. Asking for a review in an existing thread or having the agent link a PR for context doesn’t give it that designation.

## Find and reference work

- **Command palette** (`Cmd/Ctrl+K`): Searches threads across connected environments by title, branch, PR, project, and message contents (use `"exact phrase"` for exact matches). On mobile, use the thread list search (or `Cmd+K` on iPad with a keyboard).
- **Copy reference**: Copies the linked PR URL if one exists, otherwise a thread link that pastes into any composer as a thread chip. Use **Copy link** in the thread menu (or **Copy thread** on mobile) to force a thread link, or **Copy other → Thread ID** for scripts and the `t3` CLI.

## Usage limits, subagents, and thread details

- **Usage limits**: When a provider hits a rate/usage limit (**Limited**), press **Resume** in an empty composer after reset (or send a message). If the provider reports a reset time, choose **Resume at reset** or **Snooze until reset**—or enable defaults in **Settings → Threads** (**Resume after usage limits** / **Snooze until limits reset**). If the provider refuses a scheduled resume without giving a new reset time, Rudy retries after 2, 5, and 15 minutes. Choose **Cancel auto-resume** or stop the thread to cancel the next retry.
- **Subagents**: Follow delegated work in the conversation or tap the agent count beside the collapsed work duration on mobile. On web and desktop, you can also use **Lineage** or the right panel's **Subagents** tab. With proactive panels enabled, the tab opens automatically when a new subagent starts. After you dismiss it, it stays closed until another subagent starts or you reopen it. Stopping a parent thread also stops its delegated subagents. Subagents started internally by the provider are read-only. Message the parent thread instead.
- **Running dev servers** (web/desktop): The thread details card lists local servers started by the thread's terminals or Claude agent with their ports. Click one to open it in the browser panel, or **Stop** to end it (macOS/Linux only).
- **Customize thread details**: Right-click the thread details card or open **Settings → Appearance → Thread details** to show or hide rows. [Git actions](./source-control.md#show-git-actions) is hidden by default on web and desktop.

## Open a thread beside the one you are in

On web and desktop, subagents, side chats, and [threads on linked machines](./remote-access.md#read-a-linked-machines-threads) open as a tab in the right panel by default so your main thread stays visible.

![The right panel, highlighted, open beside a thread. Its + button opens a new tab: Browser, Terminal, Pull request, Linked items, Device, or Side chat](./images/right-panel.webp)

- Hold `Cmd`/`Ctrl` while clicking (or middle-click) to open in the main view instead.
- Change the default in **Settings → Chat → Open subagents and side chats in**.
- From a right-panel tab, choose **Open in main view** to promote it.
- On mobile, they open in the inspector where available, or full screen otherwise.

## Pop a thread out into its own window (beta)

In the desktop app, enable **Settings → Labs → Thread pop-out windows**. Then choose **Pop out into window** from the thread's title menu, its right-click menu in the sidebar, or the command palette. You can also bind a key to `thread.popout`. The thread opens in its own window, so you can keep it on another screen while you work in the main window.

- A pop-out shows one thread with its thread details, terminal, and right panel. Files, diffs, pull requests, and commands you open or run there stay in that window. It has no thread list.
- To bring a thread back, choose **Return to main window** from the pop-out's title menu, or **Bring back here** in the main window. Closing the pop-out also returns the thread, and leaves the main window where it is. A running turn and open terminals continue.
- When you follow a link to another thread from a pop-out, its own window comes forward if it has one. Otherwise, the thread opens in the main window. A quote takes you to the quoted text in the window that shows it.
- New threads, Settings, and the command palette open in the main window. The pop-out stays open.
- A browser tab that the desktop app hosts stays in the main window. Its tab in the pop-out offers **Return to main window to view browser**. Side chats and other threads opened as right-panel tabs show again when the thread returns.
- Pop-outs close with the main window.

## Side chats

Ask a quick side question about a thread without polluting its history. A side chat starts with the parent thread's context, folder, model, and permissions while the parent keeps working.

- **Start** (web/desktop): Send `/side <question>` or `/btw <question>`, or choose **Side chat** from the right panel's **+** menu.
- **Ask about a passage** (web/desktop): Select text in an assistant message or an HTML preview in the chat and click **Ask in side chat**. A new side chat opens with the selection quoted in its composer. Nothing is sent until you send it, and the parent thread's draft stays as it is. The action shows once the thread's worktree is set up, and needs a server that supports side chats.
- Side chats stay in their original project. To continue in another project, choose **Fork from this response** under a reply, then move the new thread. On web and desktop, **Context from** links back to the thread that supplied the side chat's context.
- **Find later**: Listed under **Side chats** in thread details (web/desktop) or above the composer (mobile); hidden from the main sidebar.
- **Bring results back**: Click **Add to chat** in the side chat, or `@`-mention its title in the parent composer (not readable by external OpenCode servers).
- **Lifecycle**: Closing an unused side chat deletes it. Deleting or archiving the parent thread deletes or archives its side chats.
