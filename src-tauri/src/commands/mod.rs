// Tauri commands, grouped by feature. Commands stay thin: validate input,
// call into git/ or storage/, and return a model.

pub mod access;
pub mod account;
pub mod branch;
pub mod cherry_pick;
pub mod clone;
pub mod commit;
pub mod diff;
pub mod fetch;
pub mod group;
pub mod identity;
pub mod log;
pub mod merge;
pub mod pull;
pub mod push;
pub mod rebase;
pub mod repo;
pub mod reset;
pub mod stage;
pub mod stash;
pub mod status;
pub mod tag;

use tauri::{AppHandle, Emitter};

use crate::error::{AppError, ErrorKind};
use crate::git::operations::parse_percent;
use crate::models::GitProgress;

/// Event name the frontend listens to for progress of any long git command.
pub const PROGRESS_EVENT: &str = "git-progress";

/// Sends one line of git output to the frontend as a "git-progress" event,
/// tagged with the operation id so each listener can pick its own lines.
pub fn emit_progress(app: &AppHandle, op_id: &str, line: &str) {
    let (phase, percent) = match parse_percent(line) {
        Some((phase, percent)) => (Some(phase), Some(percent)),
        None => (None, None),
    };
    let event = GitProgress {
        op_id: op_id.to_string(),
        line: line.to_string(),
        phase,
        percent,
    };
    if let Err(err) = app.emit(PROGRESS_EVENT, event) {
        eprintln!("Could not send progress: {err}");
    }
}

/// Runs blocking work (usually a git process) on a worker thread and waits
/// for it without blocking the UI thread. Use it from `async` commands.
///
/// `Send + 'static`: the work moves to another thread, so it may only
/// capture values it owns (no borrowed references) that are safe to send.
pub async fn run_blocking<T>(
    work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError>
where
    T: Send + 'static,
{
    match tauri::async_runtime::spawn_blocking(work).await {
        Ok(result) => result,
        // Only happens if the work panicked.
        Err(err) => Err(AppError::new(
            ErrorKind::Io,
            format!("A background task stopped unexpectedly: {err}"),
        )),
    }
}

/// Runs `apply` on each repository in the background (group or picked
/// repositories, steps 14b / 15b / 35c). One that fails doesn't stop the
/// others: it is reported as "name: reason". Returns (changed, failed).
pub(crate) async fn apply_to_repos(
    repos: Vec<crate::models::RepoEntry>,
    apply: impl Fn(&std::path::Path) -> Result<bool, AppError> + Send + 'static,
) -> Result<(u32, Vec<String>), AppError> {
    run_blocking(move || {
        let mut changed = 0;
        let mut failed = Vec::new();
        for repo in repos {
            match apply(std::path::Path::new(&repo.path)) {
                Ok(true) => changed += 1,
                Ok(false) => {}
                Err(err) => failed.push(format!("{}: {}", repo.name, err.message)),
            }
        }
        Ok((changed, failed))
    })
    .await
}
