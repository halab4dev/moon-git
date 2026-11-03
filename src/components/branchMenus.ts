import { Menu } from "@tauri-apps/api/menu";
import { ask, message } from "@tauri-apps/plugin-dialog";
import {
  checkoutBranch,
  createBranch,
  deleteBranch,
  deleteBranches,
  deleteRemoteBranch,
  renameBranch,
  setBranchUpstream,
} from "../api/branch";
import { toAppError } from "../api/errors";
import { listRefs } from "../api/log";
import { getMergePreview, mergeIntoCurrent } from "../api/merge";
import { getRebasePreview, rebaseCurrent } from "../api/rebase";
import { getResetPreview, resetCurrent } from "../api/reset";
import { cherryPickCommit } from "../api/cherryPick";
import { getStatus } from "../api/status";
import { deleteTag } from "../api/tag";
import { listRemotes } from "../api/sync";
import type { TagInfo } from "../types/branches";
import { useDialogStore } from "../stores/dialogs";
import { renameInSavedSelection } from "./refSelection";
import { withSignIn } from "./signIn";
import type { AppError } from "../types/error";
import type { CommitRef, CommitSummary, RefInfo } from "../types/log";
import type { RepoStatus } from "../types/status";

// Native menus and dialogs for branches, used from the sidebar's branch
// panel and from right-clicking a commit in the History tab.
// Like sidebarMenus.ts: menu actions can't be awaited, so each starts a task.
//
// Everything that deletes asks first (CLAUDE.md: no destructive git command
// without a confirmation in the UI).

/** Where results go: the new status after a change, or an error to show. */
export interface BranchCallbacks {
  onStatus: (status: RepoStatus) => void;
  onError: (error: AppError) => void;
}

/** Runs a branch action and reports its outcome through `callbacks`. */
async function perform(action: () => Promise<RepoStatus>, callbacks: BranchCallbacks) {
  try {
    callbacks.onStatus(await action());
  } catch (err) {
    callbacks.onError(toAppError(err));
  }
}

const SEPARATOR = { item: "Separator" as const };

// "Upstream of main ▸": every remote branch to track (check mark on the
// current one), and "Stop Tracking".
function upstreamMenu(repoId: string, branch: RefInfo, remote: RefInfo[], callbacks: BranchCallbacks) {
  if (remote.length === 0 && branch.upstream === null) {
    return [];
  }
  const choose = (upstream: string | null) =>
    void perform(() => setBranchUpstream(repoId, branch.fullName, upstream), callbacks);
  return [
    {
      text: `Upstream of "${branch.name}"`,
      items: [
        ...remote.map((info) => ({
          text: info.name,
          checked: info.fullName === branch.upstream,
          action: () => choose(info.fullName),
        })),
        ...(remote.length > 0 ? [SEPARATOR] : []),
        { text: "Stop Tracking", enabled: branch.upstream !== null, action: () => choose(null) },
      ],
    },
  ];
}

/** A branch in the sidebar's branch panel. */
export interface BranchItem {
  /** "refs/heads/main" or "refs/remotes/origin/main". */
  fullName: string;
  /** Shown name: "main", or "origin/main" for a remote branch. */
  name: string;
  kind: "branch" | "remote";
  current: boolean;
}

/**
 * Right-click on a branch in the sidebar (step 25): the actions for this one
 * branch. (The sidebar replaced the old branch menu of the repo header.)
 */
export async function showBranchItemMenu(repoId: string, item: BranchItem, callbacks: BranchCallbacks) {
  const isLocal = item.kind === "branch";
  // A local branch also gets "Upstream of …": that needs its current
  // upstream and the remote branches to choose from.
  let refs: RefInfo[] = [];
  if (isLocal) {
    try {
      refs = await listRefs(repoId);
    } catch (err) {
      callbacks.onError(toAppError(err));
      return;
    }
  }
  const info: RefInfo = refs.find((r) => r.fullName === item.fullName) ?? {
    fullName: item.fullName,
    name: item.name,
    kind: item.kind,
    current: item.current,
    upstream: null,
  };
  const remote = refs.filter((r) => r.kind === "remote");
  const others = item.current
    ? []
    : [
        { text: `Check Out ${item.name}`, action: () => void perform(() => checkoutBranch(repoId, item.fullName), callbacks) },
        SEPARATOR,
        { text: `Merge ${item.name} into Current Branch…`, action: () => void askMerge(repoId, item.fullName, callbacks) },
        {
          text: `Rebase Current Branch onto ${item.name}…`,
          action: () => void confirmRebase(repoId, item.fullName, callbacks),
        },
      ];
  const menu = await Menu.new({
    items: [
      ...others,
      ...(others.length > 0 ? [SEPARATOR] : []),
      { text: "New Branch from Here…", action: () => askNewBranch(repoId, item.fullName, item.name, callbacks) },
      ...(isLocal ? [{ text: `Rename ${item.name}…`, action: () => askRename(repoId, info, callbacks) }] : []),
      ...(isLocal ? upstreamMenu(repoId, info, remote, callbacks) : []),
      ...(isLocal && !item.current
        ? [SEPARATOR, { text: `Delete ${item.name}…`, action: () => void confirmDeleteLocal(repoId, info, callbacks) }]
        : []),
      ...(isLocal
        ? []
        : [SEPARATOR, { text: `Delete ${item.name} on the Server…`, action: () => void confirmDeleteRemote(repoId, info, callbacks) }]),
    ],
  });
  await menu.popup();
}

/** Double-click on a branch in the sidebar: check it out (a remote one gets a tracking branch). */
export function checkOutItem(repoId: string, item: BranchItem, callbacks: BranchCallbacks) {
  if (!item.current) {
    void perform(() => checkoutBranch(repoId, item.fullName), callbacks);
  }
}

/** Right-click on a commit in the History tab. */
export async function showCommitMenu(repoId: string, commit: CommitSummary, callbacks: BranchCallbacks) {
  const local = commit.refs.filter((r) => r.kind === "branch");
  const remote = commit.refs.filter((r) => r.kind === "remote");
  const checkoutable = [...local.filter((r) => !r.current), ...remote];

  const menu = await Menu.new({
    items: [
      {
        text: "Create Branch Here…",
        action: () => askNewBranch(repoId, commit.id, commit.id.slice(0, 8), callbacks),
      },
      {
        text: "Create Tag Here…",
        action: () => askNewTag(repoId, commit.id, commit.id.slice(0, 8), callbacks),
      },
      ...(checkoutable.length > 0 ? [SEPARATOR] : []),
      ...checkoutable.map((r) => ({
        text: `Check Out ${r.name}`,
        action: () => void perform(() => checkoutBranch(repoId, fullNameOf(r)), callbacks),
      })),
      ...(local.length + remote.length > 0 ? [SEPARATOR] : []),
      ...local.map((r) => ({
        text: `Rename ${r.name}…`,
        action: () => askRename(repoId, toRefInfo(r), callbacks),
      })),
      ...local
        .filter((r) => !r.current)
        .map((r) => ({
          text: `Delete ${r.name}…`,
          action: () => void confirmDeleteLocal(repoId, toRefInfo(r), callbacks),
        })),
      ...remote.map((r) => ({
        text: `Delete ${r.name} on the Server…`,
        action: () => void confirmDeleteRemote(repoId, toRefInfo(r), callbacks),
      })),
      SEPARATOR,
      ...mergeItems(repoId, commit, callbacks),
      ...rebaseItems(repoId, commit, callbacks),
      SEPARATOR,
      {
        text: "Cherry-Pick…",
        action: () => askCherryPick(repoId, commit, callbacks),
      },
      {
        text: "Reset Current Branch to Here…",
        action: () => void askReset(repoId, commit.id, callbacks),
      },
    ],
  });
  await menu.popup();
}

// "Merge feature into Current Branch…" for each branch or tag on the commit
// (not the current branch itself), or the bare commit when it has none.
function mergeItems(repoId: string, commit: CommitSummary, callbacks: BranchCallbacks) {
  const named = commit.refs.filter((r) => r.kind !== "head" && !r.current);
  if (named.length === 0) {
    return [
      {
        text: `Merge Commit ${commit.id.slice(0, 8)} into Current Branch…`,
        action: () => void askMerge(repoId, commit.id, callbacks),
      },
    ];
  }
  return named.map((r) => ({
    text: `Merge ${r.name} into Current Branch…`,
    action: () => void askMerge(repoId, fullNameOf(r), callbacks),
  }));
}

// "Rebase Current Branch onto feature…", like mergeItems.
function rebaseItems(repoId: string, commit: CommitSummary, callbacks: BranchCallbacks) {
  const named = commit.refs.filter((r) => r.kind !== "head" && !r.current);
  if (named.length === 0) {
    return [
      {
        text: `Rebase Current Branch onto Commit ${commit.id.slice(0, 8)}…`,
        action: () => void confirmRebase(repoId, commit.id, callbacks),
      },
    ];
  }
  return named.map((r) => ({
    text: `Rebase Current Branch onto ${r.name}…`,
    action: () => void confirmRebase(repoId, fullNameOf(r), callbacks),
  }));
}

// History labels carry short names; the full name follows from the kind.
function fullNameOf(r: CommitRef): string {
  switch (r.kind) {
    case "branch":
      return `refs/heads/${r.name}`;
    case "tag":
      return `refs/tags/${r.name}`;
    default:
      return `refs/remotes/${r.name}`;
  }
}

function toRefInfo(r: CommitRef): RefInfo {
  return { fullName: fullNameOf(r), name: r.name, kind: r.kind, current: r.current, upstream: null };
}

// ---- dialogs ----

/**
 * "New Branch" dialog. `start`: commit id (or full ref name) to start from;
 * null = the current commit. `startLabel` says where in the title.
 */
export function askNewBranch(repoId: string, start: string | null, startLabel: string, callbacks: BranchCallbacks) {
  useDialogStore().askName({
    title: `New Branch at ${startLabel}`,
    confirmLabel: "Create",
    initial: "",
    option: { label: "Check out the new branch", initial: true },
    submit: async (name, checkOut) => {
      try {
        callbacks.onStatus(await createBranch(repoId, name, start, checkOut));
        return null;
      } catch (err) {
        // Shown inside the dialog, which stays open to fix the name.
        return toAppError(err).message;
      }
    },
  });
}

export function askRename(repoId: string, branch: RefInfo, callbacks: BranchCallbacks) {
  useDialogStore().askName({
    title: `Rename Branch "${branch.name}"`,
    confirmLabel: "Rename",
    initial: branch.name,
    submit: async (name) => {
      try {
        const status = await renameBranch(repoId, branch.fullName, name);
        // Before onStatus: the History tab re-reads its saved choice when the status changes.
        renameInSavedSelection(repoId, branch.fullName, `refs/heads/${name.trim()}`);
        callbacks.onStatus(status);
        return null;
      } catch (err) {
        return toAppError(err).message;
      }
    },
  });
}

// Two steps: a normal delete first. If git says the branch has commits found
// nowhere else, ask again, more clearly, before forcing it.
async function confirmDeleteLocal(repoId: string, branch: RefInfo, callbacks: BranchCallbacks) {
  const confirmed = await ask(`Delete the branch "${branch.name}"?\n\nOnly the branch name is removed on this computer.`, {
    title: "Delete Branch",
    kind: "warning",
    okLabel: "Delete",
    cancelLabel: "Cancel",
  });
  if (!confirmed) {
    return;
  }
  try {
    callbacks.onStatus(await deleteBranch(repoId, branch.fullName, false));
    return;
  } catch (err) {
    const error = toAppError(err);
    if (error.kind !== "notMerged") {
      callbacks.onError(error);
      return;
    }
    const force = await ask(`${error.message}\n\nDelete "${branch.name}" anyway?`, {
      title: "Branch Not Merged",
      kind: "warning",
      okLabel: "Delete Anyway",
      cancelLabel: "Keep Branch",
    });
    if (force) {
      await perform(() => deleteBranch(repoId, branch.fullName, true), callbacks);
    }
  }
}

// Shows what the merge would do first (in the dialog), then merges.
async function askMerge(repoId: string, source: string, callbacks: BranchCallbacks) {
  let preview;
  try {
    preview = await getMergePreview(repoId, source);
  } catch (err) {
    callbacks.onError(toAppError(err));
    return;
  }
  if (preview.upToDate) {
    await message(`"${preview.branch}" already contains everything in "${preview.source}".`, {
      title: "Nothing to Merge",
      kind: "info",
    });
    return;
  }
  useDialogStore().askMerge({
    preview,
    submit: async (mode) => {
      try {
        callbacks.onStatus(await mergeIntoCurrent(repoId, source, mode));
        return null;
      } catch (err) {
        const error = toAppError(err);
        if (error.kind !== "conflict") {
          // Nothing changed: show it in the dialog, which stays open.
          return error.message;
        }
        // Conflicts: the merge did change files. Close the dialog, show the
        // new status (conflicted files), then the explanation.
        await perform(() => getStatus(repoId), callbacks);
        callbacks.onError(error);
        return null;
      }
    },
  });
}

// Rebasing rewrites commits, so it always asks first, and says plainly when
// some of those commits are already on the server.
async function confirmRebase(repoId: string, onto: string, callbacks: BranchCallbacks) {
  let preview;
  try {
    preview = await getRebasePreview(repoId, onto);
  } catch (err) {
    callbacks.onError(toAppError(err));
    return;
  }
  const { branch, commits, pushed } = preview;
  if (preview.upToDate) {
    await message(`"${branch}" already starts from "${preview.onto}".`, { title: "Nothing to Rebase", kind: "info" });
    return;
  }
  let text =
    commits === 0
      ? `"${branch}" has no commits of its own: it simply moves forward to "${preview.onto}".`
      : `The ${commits} commit(s) of "${branch}" that are not in "${preview.onto}" will be replayed on top of it, as new commits.`;
  if (pushed > 0) {
    text += `\n\n${pushed} of them are already pushed. Afterwards, pushing "${branch}" needs --force (MoonGit never forces), and anyone who pulled them has to fix their copy.`;
  }
  const confirmed = await ask(text, {
    title: `Rebase "${branch}" onto "${preview.onto}"`,
    kind: pushed > 0 ? "warning" : "info",
    okLabel: "Rebase",
    cancelLabel: "Cancel",
  });
  if (!confirmed) {
    return;
  }
  try {
    callbacks.onStatus(await rebaseCurrent(repoId, onto));
  } catch (err) {
    // On conflicts the rebase changed files and waits halfway: show that
    // status first, then the explanation.
    const error = toAppError(err);
    if (error.kind === "conflict") {
      await perform(() => getStatus(repoId), callbacks);
    }
    callbacks.onError(error);
  }
}

// Cherry-pick dialog (Commit / Apply to Working Tree).
function askCherryPick(repoId: string, commit: CommitSummary, callbacks: BranchCallbacks) {
  useDialogStore().askCherryPick({
    commitId: commit.id,
    subject: commit.subject,
    isMerge: commit.parents.length > 1,
    submit: async (mode) => {
      try {
        callbacks.onStatus(await cherryPickCommit(repoId, commit.id, mode));
        return null;
      } catch (err) {
        const error = toAppError(err);
        if (error.kind !== "conflict") {
          return error.message;
        }
        // As for merge: files changed, so close, show the new status, then explain.
        await perform(() => getStatus(repoId), callbacks);
        callbacks.onError(error);
        return null;
      }
    },
  });
}

// Reset dialog (Soft / Mixed / Hard). `target`: the commit id.
async function askReset(repoId: string, target: string, callbacks: BranchCallbacks) {
  let preview;
  try {
    preview = await getResetPreview(repoId, target);
  } catch (err) {
    callbacks.onError(toAppError(err));
    return;
  }
  useDialogStore().askReset({
    preview,
    submit: async (mode) => {
      try {
        callbacks.onStatus(await resetCurrent(repoId, target, mode));
        return null;
      } catch (err) {
        return toAppError(err).message;
      }
    },
  });
}

async function confirmDeleteRemote(repoId: string, branch: RefInfo, callbacks: BranchCallbacks) {
  const confirmed = await ask(
    `Delete "${branch.name}" on the server?\n\nThe branch disappears for everyone who uses this repository. Your local branches are not changed.`,
    { title: "Delete Remote Branch", kind: "warning", okLabel: "Delete on Server", cancelLabel: "Cancel" },
  );
  if (confirmed) {
    // No progress shown: deleting a branch transfers almost nothing.
    await perform(() => withSignIn(() => deleteRemoteBranch(crypto.randomUUID(), repoId, branch.fullName)), callbacks);
  }
}

/**
 * Deletes several local branches (step 36), e.g. the ones deleted on the
 * server. Asked first; branches with commits found nowhere else are asked
 * about a second time before forcing, as for a single branch.
 */
export async function confirmDeleteLocals(
  repoId: string,
  branches: { fullName: string; name: string }[],
  callbacks: BranchCallbacks,
) {
  if (branches.length === 0) {
    return;
  }
  const list = (names: string[]) => {
    const shown = names.slice(0, 12).map((name) => `• ${name}`);
    if (names.length > 12) {
      shown.push(`… and ${names.length - 12} more`);
    }
    return shown.join("\n");
  };
  const confirmed = await ask(
    `Delete ${branches.length} branches?\n\n${list(branches.map((b) => b.name))}\n\nOnly the branch names are removed on this computer.`,
    { title: "Delete Branches", kind: "warning", okLabel: "Delete", cancelLabel: "Cancel" },
  );
  if (!confirmed) {
    return;
  }
  try {
    const first = await deleteBranches(
      repoId,
      branches.map((b) => b.fullName),
      false,
    );
    callbacks.onStatus(first.status);
    let failed = first.failed;
    if (first.notMerged.length > 0) {
      const names = first.notMerged.map((full) => full.replace(/^refs\/heads\//, ""));
      const force = await ask(
        `${names.length} of them have commits that are not in any other branch:\n\n${list(names)}\n\nDeleting them anyway makes those commits hard to find (git keeps them for a while in its reflog).`,
        { title: "Delete Unmerged Branches", kind: "warning", okLabel: "Delete Anyway", cancelLabel: "Keep Them" },
      );
      if (force) {
        const second = await deleteBranches(repoId, first.notMerged, true);
        callbacks.onStatus(second.status);
        failed = [...failed, ...second.failed];
      }
    }
    if (failed.length > 0) {
      await message(`These branches could not be deleted:\n\n${failed.join("\n")}`, {
        title: "Delete Branches",
        kind: "warning",
      });
    }
  } catch (err) {
    callbacks.onError(toAppError(err));
  }
}

// ---- tags (step 37a) ----

/** Tag commands return nothing: reload the status so every list follows. */
async function refreshAfterTagChange(repoId: string, callbacks: BranchCallbacks) {
  try {
    callbacks.onStatus(await getStatus(repoId));
  } catch (err) {
    callbacks.onError(toAppError(err));
  }
}

/** `target`: commit id or full ref name; null = the current commit. */
export function askNewTag(repoId: string, target: string | null, targetLabel: string, callbacks: BranchCallbacks) {
  useDialogStore().askTag({
    repoId,
    target,
    targetLabel,
    created: () => void refreshAfterTagChange(repoId, callbacks),
  });
}

/**
 * The panel runs the server actions itself (step 37b), to show their
 * progress and a Cancel button on the tag's row instead of a popup.
 */
export interface TagServerActions {
  /** `name` null: every tag. */
  push: (remote: string, name: string | null) => void;
  deleteOnServer: (remote: string, tag: TagInfo) => void;
}

/** Right-click on a tag in the branch panel. */
export async function showTagMenu(repoId: string, tag: TagInfo, callbacks: BranchCallbacks, server: TagServerActions) {
  const remotes = await listRemotes(repoId).catch(() => [] as string[]);
  const menu = await Menu.new({
    items: [
      { text: "New Branch from Here…", action: () => askNewBranch(repoId, tag.fullName, tag.name, callbacks) },
      { text: "New Tag Here…", action: () => askNewTag(repoId, tag.fullName, tag.name, callbacks) },
      SEPARATOR,
      // The server. One entry per remote when there are several.
      ...perRemote(remotes, "Push", (remote) => () => server.push(remote, tag.name)),
      SEPARATOR,
      { text: `Delete Tag ${tag.name}…`, action: () => void confirmDeleteTag(repoId, tag, callbacks) },
      ...perRemote(remotes, "Delete Tag on", (remote) => () => void askDeleteOnServer(remote, tag, server), "…"),
    ],
  });
  await menu.popup();
}

/** Right-click on the "Tags" group: new tag, send every tag. */
export async function showTagsGroupMenu(repoId: string, newTagAtHead: () => void, server: TagServerActions) {
  const remotes = await listRemotes(repoId).catch(() => [] as string[]);
  const menu = await Menu.new({
    items: [
      { text: "New Tag at the Current Commit…", action: newTagAtHead },
      SEPARATOR,
      ...perRemote(remotes, "Push All Tags to", (remote) => () => server.push(remote, null)),
    ],
  });
  await menu.popup();
}

// "Push to origin", or "Push to ▸ origin / upstream" with several remotes,
// or a greyed-out entry without any.
function perRemote(remotes: string[], verb: string, action: (remote: string) => () => void, ellipsis = "") {
  const label = verb.endsWith("to") || verb.endsWith("on") ? verb : `${verb} to`;
  if (remotes.length === 0) {
    return [{ text: `${label} … (no remote)`, enabled: false }];
  }
  if (remotes.length === 1) {
    return [{ text: `${label} ${remotes[0]}${ellipsis}`, action: action(remotes[0]) }];
  }
  return [{ text: label, items: remotes.map((remote) => ({ text: `${remote}${ellipsis}`, action: action(remote) })) }];
}

// Destructive on the server: asked first (CLAUDE.md).
async function askDeleteOnServer(remote: string, tag: TagInfo, server: TagServerActions) {
  const confirmed = await ask(
    `Delete the tag "${tag.name}" on ${remote}?\n\nOthers won't get it any more. Anyone who already fetched it keeps a copy, and the tag on this computer stays.`,
    { title: "Delete Tag on the Server", kind: "warning", okLabel: "Delete on Server", cancelLabel: "Cancel" },
  );
  if (confirmed) {
    server.deleteOnServer(remote, tag);
  }
}

async function confirmDeleteTag(repoId: string, tag: TagInfo, callbacks: BranchCallbacks) {
  const confirmed = await ask(
    `Delete the tag "${tag.name}"?\n\nOnly on this computer: if it was pushed, it stays on the server.`,
    { title: "Delete Tag", kind: "warning", okLabel: "Delete", cancelLabel: "Cancel" },
  );
  if (!confirmed) {
    return;
  }
  try {
    await deleteTag(repoId, tag.name);
  } catch (err) {
    callbacks.onError(toAppError(err));
    return;
  }
  await refreshAfterTagChange(repoId, callbacks);
}
