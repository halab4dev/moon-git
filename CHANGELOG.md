# Changelog

All notable changes to MoonGit are written here, newest first.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

When releasing: add a `## [x.y.z] - YYYY-MM-DD` section, set the same version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then push the tag `vx.y.z`. The release workflow copies that section into the GitHub Release.

## [1.0.0] - 2026-11-04

The first release: everything on the original roadmap.

### Repositories
- A list of local repositories in groups and subgroups: create, rename and delete groups; drag repositories and whole groups between groups.
- Select several repositories (⌘-click, ⇧-click) to move them, set their commit identity or login, or remove them at once.
- Add an existing local repository, or clone a remote one with live progress and Cancel.

### Working tree and commits
- Changed files split into staged, unstaged and untracked, with SmartGit-style states.
- Stage, unstage and discard changes. Discarded new files go to the system Trash.
- Side-by-side diff (Monaco) in its own window.
- Commit dialog: message, amend, Commit or Commit and Push.
- Commit identity (`user.name` / `user.email`) per repository or for a whole group.

### Sync
- Fetch (all remotes, with `--prune`), pull and push, with progress and Cancel; ahead / behind counts.
- Local branches whose upstream was deleted on the server are marked "deleted on server" and can be deleted several at once.
- Pull asks whether to rebase or merge when the branch has diverged.
- Force push with lease: shows the commits the server would lose and asks first.

### History
- Commit graph with lanes; choose which branches, remote branches and tags to show.
- Filter by commit id or message: highlight or hide the commits that don't match.
- Virtualized list that loads more as you scroll; Today / Yesterday times.
- Commit details: message, changed files and their diffs.

### Branches, tags and remotes
- Branches panel: local branches (current, ahead / behind, deleted on server), remote branches per remote with their URL.
- Check out (also from a searchable dialog), create, rename, delete local and server branches, set or unset the upstream.
- Tags: list, create (lightweight or annotated), delete, push one or all, delete on the server.
- Add a remote and edit a remote's URL.

### Login
- MoonGit acts as git's credential helper: a Sign in dialog asks for a token when an HTTPS server needs one, and keeps it in the system keychain (never in a file).
- MoonGit → Accounts… lists saved accounts.
- Login per repository or group: an SSH key of your choice or the computer's SSH settings; MoonGit's accounts or the computer's own credential helpers for HTTPS.

### Advanced operations
- Stash: create (optionally with untracked files), apply, apply and drop, drop.
- Merge (fast-forward, merge commit, or only into the working tree), rebase, reset (soft / mixed / hard), cherry-pick (as a commit or only the changes).
- Conflicts: in-progress merge / rebase / cherry-pick with Continue / Skip / Abort; take ours / theirs; a 3-column Conflict Solver.

### App
- Menu bar with keyboard shortcuts.
- Light, dark or system theme.
- Animated welcome screen.
- Destructive actions always ask for confirmation first.
- Installers for macOS (Apple Silicon and Intel), Linux (deb, rpm, AppImage) and Windows, built by GitHub Actions. Windows is untested, and the apps are not signed.

[1.0.0]: https://github.com/halab4dev/moon-git/releases/tag/v1.0.0
