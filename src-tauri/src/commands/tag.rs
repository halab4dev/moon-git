use tauri::State;

use super::run_blocking;
use crate::error::AppError;
use crate::git;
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
