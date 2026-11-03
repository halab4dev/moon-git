import { invoke } from "@tauri-apps/api/core";

// Tags (step 37a). The list comes with listBranches (BranchList.tags).

/**
 * `target`: commit id or full ref name; null = the current commit.
 * `message`: an annotated tag; null or empty = a lightweight one.
 */
export function createTag(repoId: string, name: string, target: string | null, message: string | null): Promise<void> {
  return invoke<void>("create_tag", { repoId, name, target, message });
}

/** On this computer only. */
export function deleteTag(repoId: string, name: string): Promise<void> {
  return invoke<void>("delete_tag", { repoId, name });
}

/** Sends tag `name` (null = every tag) to `remote`. Progress tagged `opId`. */
export function pushTag(opId: string, repoId: string, remote: string, name: string | null): Promise<void> {
  return invoke<void>("push_tag", { opId, repoId, remote, name });
}

/** Deletes tag `name` on `remote`; the tag on this computer stays. */
export function deleteServerTag(opId: string, repoId: string, remote: string, name: string): Promise<void> {
  return invoke<void>("delete_server_tag", { opId, repoId, remote, name });
}
