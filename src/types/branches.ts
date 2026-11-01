// Mirror BranchList and friends in src-tauri/src/models.rs.

export interface LocalBranch {
  name: string;
  /** "refs/heads/main". */
  fullName: string;
  current: boolean;
  /** e.g. "origin/main"; null when it tracks nothing. */
  upstream: string | null;
  ahead: number;
  behind: number;
  /** The upstream was deleted on the server. */
  upstreamGone: boolean;
}

export interface RemoteBranch {
  /** Without the remote: "main", "feature/x". */
  name: string;
  /** "refs/remotes/origin/main". */
  fullName: string;
}

export interface RemoteGroup {
  /** "origin", "upstream". */
  name: string;
  /** As written in the config; null for refs left over from a removed remote. */
  url: string | null;
  branches: RemoteBranch[];
}

export interface BranchList {
  /** Newest first (step 37a). */
  tags: TagInfo[];
  local: LocalBranch[];
  remotes: RemoteGroup[];
}

/** Mirrors TagInfo in src-tauri/src/models.rs (step 37a). */
export interface TagInfo {
  /** "v1.0". */
  name: string;
  /** "refs/tags/v1.0". */
  fullName: string;
  /** The commit it names (null for the rare tag of a tree or a file). */
  commit: string | null;
  /** Made with a message: also records who and when. */
  annotated: boolean;
  /** First line of the message of an annotated tag. */
  message: string | null;
}
