// Tags (step 37a): names for a commit that don't move, e.g. "v1.2.0".
//   - lightweight tag: just the name (like a branch that never moves);
//   - annotated tag: also a message, who made it and when (`git tag -a`).

use std::path::Path;

use crate::error::{AppError, ErrorKind};
use crate::git::operations::{Operations, run_git_with_progress};
use crate::git::push::list_remotes;
use crate::git::refs::list_refs;
use crate::git::runner::{run_git, run_git_with_input};
use crate::git::show::check_commit_id;
use crate::models::TagInfo;

/// Every tag, newest first.
pub fn list(repo: &Path) -> Result<Vec<TagInfo>, AppError> {
    // %(objecttype): "commit" for a lightweight tag, "tag" for an annotated
    // one, whose commit is then %(*objectname) (the "*" looks through the tag).
    let output = run_git(
        repo,
        &[
            "for-each-ref",
            "--sort=-creatordate",
            "--format=%(refname)%1f%(objecttype)%1f%(objectname)%1f%(*objectname)%1f%(contents:subject)",
            "refs/tags",
        ],
    )?;
    Ok(output.lines().filter_map(parse_line).collect())
}

fn parse_line(line: &str) -> Option<TagInfo> {
    let fields: Vec<&str> = line.split('\x1f').collect();
    let [full_name, kind, object, target, subject] = fields[..] else {
        return None;
    };
    let name = full_name.strip_prefix("refs/tags/")?;
    let annotated = kind == "tag";
    // A tag can also point at a tree or a blob (rare): no commit then.
    let commit = match kind {
        "tag" => target,
        "commit" => object,
        _ => "",
    };
    Some(TagInfo {
        name: name.to_string(),
        full_name: full_name.to_string(),
        commit: Some(commit.to_string()).filter(|id| !id.is_empty()),
        annotated,
        message: if annotated && !subject.is_empty() {
            Some(subject.to_string())
        } else {
            None
        },
    })
}

/// Creates tag `name` at `target` (a commit id or a full ref name; None =
/// the current commit). With a `message`: an annotated tag.
pub fn create(
    repo: &Path,
    name: &str,
    target: Option<&str>,
    message: Option<&str>,
) -> Result<(), AppError> {
    let name = check_name(repo, name)?;
    if list(repo)?.iter().any(|tag| tag.name == name) {
        return Err(invalid(format!("A tag named \"{name}\" already exists.")));
    }
    let target = match target {
        None => "HEAD".to_string(),
        Some(full) if full.starts_with("refs/") => {
            if !list_refs(repo)?.iter().any(|r| r.full_name == full) {
                return Err(AppError::new(
                    ErrorKind::NotFound,
                    format!("{full} no longer exists."),
                ));
            }
            full.to_string()
        }
        Some(commit) => {
            check_commit_id(commit)?;
            commit.to_string()
        }
    };
    match message.map(str::trim).filter(|m| !m.is_empty()) {
        // The message through stdin (-F -), like commit messages: never an argument.
        Some(text) => {
            run_git_with_input(
                repo,
                &["tag", "--annotate", "--file=-", "--", &name, &target],
                text,
            )?;
        }
        None => {
            run_git(repo, &["tag", "--", &name, &target])?;
        }
    }
    Ok(())
}

/// Deletes a tag on this computer only (not on the server).
pub fn delete(repo: &Path, name: &str) -> Result<(), AppError> {
    if !list(repo)?.iter().any(|tag| tag.name == name) {
        return Err(AppError::new(
            ErrorKind::NotFound,
            format!("There is no tag \"{name}\"."),
        ));
    }
    run_git(repo, &["tag", "--delete", "--", name])?;
    Ok(())
}

// ---- the server (step 37b) ----
// Push doesn't send tags by itself: they go up only when asked.

/// Sends tag `name` to `remote`; None = every tag.
pub fn push(
    ops: &Operations,
    op_id: &str,
    repo: &Path,
    remote: &str,
    name: Option<&str>,
    on_line: impl FnMut(&str),
) -> Result<(), AppError> {
    check_remote(repo, remote)?;
    match name {
        Some(name) => {
            if !list(repo)?.iter().any(|tag| tag.name == name) {
                return Err(AppError::new(
                    ErrorKind::NotFound,
                    format!("There is no tag \"{name}\"."),
                ));
            }
            // The full name, so a branch with the same name is never meant.
            let full = format!("refs/tags/{name}");
            run_git_with_progress(
                ops,
                op_id,
                repo,
                &["push", "--progress", "--", remote, &full],
                on_line,
            )
        }
        None => run_git_with_progress(
            ops,
            op_id,
            repo,
            &["push", "--progress", "--tags", "--", remote],
            on_line,
        ),
    }
}

/// Deletes tag `name` on `remote` (the tag on this computer stays).
pub fn delete_on_server(
    ops: &Operations,
    op_id: &str,
    repo: &Path,
    remote: &str,
    name: &str,
    on_line: impl FnMut(&str),
) -> Result<(), AppError> {
    check_remote(repo, remote)?;
    let name = check_name(repo, name)?;
    let full = format!("refs/tags/{name}");
    run_git_with_progress(
        ops,
        op_id,
        repo,
        &["push", "--progress", "--delete", "--", remote, &full],
        on_line,
    )
}

/// Only remotes git knows: a value like "--force" never gets through.
fn check_remote(repo: &Path, remote: &str) -> Result<(), AppError> {
    if list_remotes(repo)?.iter().any(|r| r == remote) {
        Ok(())
    } else {
        Err(invalid(format!("There is no remote named \"{remote}\".")))
    }
}

/// Trimmed; git's rules for ref names (no spaces, "..", "~"…), and not
/// starting with "-".
fn check_name(repo: &Path, name: &str) -> Result<String, AppError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(invalid("Enter a tag name, e.g. v1.0.".to_string()));
    }
    if name.starts_with('-') {
        return Err(invalid("A tag name cannot start with \"-\".".to_string()));
    }
    let full = format!("refs/tags/{name}");
    run_git(repo, &["check-ref-format", &full]).map_err(|_| {
        invalid(format!(
            "\"{name}\" is not a valid tag name (no spaces, \"..\", \"~\", \"^\", \":\", \"?\", \"*\" or \"[\")."
        ))
    })?;
    Ok(name.to_string())
}

fn invalid(message: String) -> AppError {
    AppError::new(ErrorKind::InvalidInput, message)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::test_support::{commit_file, git, server_and_clone};

    #[test]
    fn creates_lists_and_deletes_tags() {
        let (_server, work) = server_and_clone();
        let root = work.path();
        let first = git(root, &["rev-parse", "HEAD"]).trim().to_string();
        commit_file(root, "second.txt");

        // Lightweight at HEAD, annotated at the first commit.
        create(root, " v2 ", None, None).unwrap();
        create(root, "v1", Some(&first), Some("First release\n\nNotes.")).unwrap();

        let tags = list(root).unwrap();
        let v1 = tags.iter().find(|t| t.name == "v1").unwrap();
        assert!(v1.annotated);
        assert_eq!(v1.commit.as_deref(), Some(first.as_str()));
        assert_eq!(v1.message.as_deref(), Some("First release"));
        let v2 = tags.iter().find(|t| t.name == "v2").unwrap();
        assert!(!v2.annotated);
        assert_eq!(v2.message, None);
        assert_eq!(v2.full_name, "refs/tags/v2");

        delete(root, "v2").unwrap();
        assert!(list(root).unwrap().iter().all(|t| t.name != "v2"));
    }

    #[test]
    fn tags_a_branch_by_its_full_name() {
        let (_server, work) = server_and_clone();
        let root = work.path();
        create(root, "at-origin", Some("refs/remotes/origin/main"), None).unwrap();
        let tag = git(root, &["rev-parse", "at-origin"]);
        assert_eq!(tag, git(root, &["rev-parse", "origin/main"]));
        let err = create(root, "x", Some("refs/heads/no-such"), None).unwrap_err();
        assert_eq!(err.kind, ErrorKind::NotFound);
    }

    fn on_server(server: &Path) -> String {
        git(
            server,
            &["for-each-ref", "--format=%(refname)", "refs/tags"],
        )
    }

    #[test]
    fn pushes_and_deletes_tags_on_the_server() {
        let (server, work) = server_and_clone();
        let root = work.path();
        let ops = Operations::new();
        create(root, "v1", None, Some("One")).unwrap();
        create(root, "v2", None, None).unwrap();

        push(&ops, "op", root, "origin", Some("v1"), |_| {}).unwrap();
        assert_eq!(on_server(server.path()).trim(), "refs/tags/v1");

        push(&ops, "op", root, "origin", None, |_| {}).unwrap();
        assert_eq!(on_server(server.path()).lines().count(), 2);

        delete_on_server(&ops, "op", root, "origin", "v1", |_| {}).unwrap();
        assert_eq!(on_server(server.path()).trim(), "refs/tags/v2");
        // Still here on this computer.
        assert!(list(root).unwrap().iter().any(|t| t.name == "v1"));
    }

    #[test]
    fn a_tag_the_server_has_elsewhere_is_rejected() {
        let (server, work) = server_and_clone();
        let ops = Operations::new();
        // Someone else pushed "v1" on another commit.
        let other = crate::git::test_support::clone_of(server.path());
        commit_file(other.path(), "other.txt");
        create(other.path(), "v1", None, None).unwrap();
        push(&ops, "op", other.path(), "origin", Some("v1"), |_| {}).unwrap();

        create(work.path(), "v1", None, None).unwrap();
        let err = push(&ops, "op", work.path(), "origin", Some("v1"), |_| {}).unwrap_err();
        assert_eq!(err.kind, ErrorKind::PushRejected, "{}", err.message);
        assert!(err.message.contains("already has a tag"), "{}", err.message);
    }

    #[test]
    fn server_actions_need_a_known_remote() {
        let (_server, work) = server_and_clone();
        let ops = Operations::new();
        create(work.path(), "v1", None, None).unwrap();
        for remote in ["upstream", "--force"] {
            let err = push(&ops, "op", work.path(), remote, Some("v1"), |_| {}).unwrap_err();
            assert_eq!(err.kind, ErrorKind::InvalidInput, "{remote}");
        }
        assert_eq!(
            push(&ops, "op", work.path(), "origin", Some("nope"), |_| {})
                .unwrap_err()
                .kind,
            ErrorKind::NotFound
        );
    }

    #[test]
    fn refuses_bad_or_taken_names() {
        let (_server, work) = server_and_clone();
        let root = work.path();
        create(root, "v1", None, None).unwrap();
        for name in ["", "-x", "bad name", "a..b", "v1"] {
            let err = create(root, name, None, None).unwrap_err();
            assert_eq!(err.kind, ErrorKind::InvalidInput, "{name:?}");
        }
        assert_eq!(delete(root, "nope").unwrap_err().kind, ErrorKind::NotFound);
        // Not a commit id: refused before running git.
        assert_eq!(
            create(root, "v2", Some("--force"), None).unwrap_err().kind,
            ErrorKind::InvalidInput
        );
    }
}
