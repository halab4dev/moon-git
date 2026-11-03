use tauri::{AppHandle, Manager, State};

use super::{emit_progress, run_blocking};
use crate::error::AppError;
use crate::git;
use crate::git::operations::Operations;
use crate::storage::repos::RepoStore;

// Tags (step 37a). The list itself comes with list_branches (BranchList.tags).

/// `target`: commit id or full ref name; null = the current commit.
/// `message`: makes an annotated tag; null or empty = a lightweight one.
#[tauri::command]
pub async fn create_tag(
    repo_id: String,
    name: String,
    target: Option<String>,
    message: Option<String>,
    store: State<'_, RepoStore>,
) -> Result<(), AppError> {
    let repo = store.repo_path(&repo_id)?;
    run_blocking(move || git::tags::create(&repo, &name, target.as_deref(), message.as_deref()))
        .await
}

/// On this computer only.
#[tauri::command]
pub async fn delete_tag(
    repo_id: String,
    name: String,
    store: State<'_, RepoStore>,
) -> Result<(), AppError> {
    let repo = store.repo_path(&repo_id)?;
    run_blocking(move || git::tags::delete(&repo, &name)).await
}

/// Sends tag `name` (null = every tag) to `remote`; "git-progress" events tagged `op_id`.
#[tauri::command]
pub async fn push_tag(
    app: AppHandle,
    op_id: String,
    repo_id: String,
    remote: String,
    name: Option<String>,
) -> Result<(), AppError> {
    let repo = app.state::<RepoStore>().repo_path(&repo_id)?;
    run_blocking(move || {
        let ops = app.state::<Operations>();
        git::tags::push(&ops, &op_id, &repo, &remote, name.as_deref(), |line| {
            emit_progress(&app, &op_id, line)
        })
    })
    .await
}

/// Deletes tag `name` on `remote`; the tag on this computer stays.
#[tauri::command]
pub async fn delete_server_tag(
    app: AppHandle,
    op_id: String,
    repo_id: String,
    remote: String,
    name: String,
) -> Result<(), AppError> {
    let repo = app.state::<RepoStore>().repo_path(&repo_id)?;
    run_blocking(move || {
        let ops = app.state::<Operations>();
        git::tags::delete_on_server(&ops, &op_id, &repo, &remote, &name, |line| {
            emit_progress(&app, &op_id, line)
        })
    })
    .await
}
