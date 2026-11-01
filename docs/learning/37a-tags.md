# Bước 37a — Tag: xem, tạo, xóa

*Bạn yêu cầu (2026-11-01). Chia: **37a** xem / tạo / xóa trên máy; **37b** đẩy tag lên server, xóa trên server.*

## Trạng thái
- `cargo test`: 246/246 (thêm 3 test). `cargo clippy`: sạch. `pnpm test`: 42/42. `pnpm build`: OK.
- Giao diện: bạn đã xem, OK. Đã commit (2026-11-02).

## Tag là gì
Một **tên cố định cho một commit**, thường để đánh dấu phiên bản (`v1.2.0`). Khác branch: branch tiến theo mỗi commit mới, tag **đứng yên**. Hai loại:

| | Lightweight | Annotated |
|---|---|---|
| Tạo | `git tag v1.0` | `git tag -a v1.0` (có message) |
| Lưu | Chỉ tên → commit | Tên → một "đối tượng tag": message, người tạo, ngày giờ → commit |
| Dùng cho | Đánh dấu tạm, cá nhân | Phiên bản phát hành (GitHub Releases dùng loại này) |

## Giao diện
**Panel Branches** có thêm nhóm **Tags** (dưới Remotes), mới nhất ở trên:

```
▾ Tags                       3  +
   ◆ v1.1.0              a1b2c3d     ← annotated (di chuột: message)
   ◆ v1.0.0              9f8e7d6
   ◇ before-refactor     5c4b3a2     ← lightweight
```

- **Tạo tag** (hộp thoại *New Tag at …*: tên + message tùy chọn):
  - nút **+** trên dòng Tags, hoặc chuột phải dòng Tags → *New Tag at the Current Commit…*;
  - **Branch → New Tag…** (⇧⌘T) trên menu bar: tại commit hiện tại;
  - tab **History** → chuột phải một commit → **Create Tag Here…**;
  - chuột phải một tag → *New Tag Here…* (thêm một tên cho cùng commit).
- Có message → **annotated** (ghi cả người tạo, ngày giờ); để trống → **lightweight**. Hộp thoại ghi rõ đang tạo loại nào.
- **Chuột phải một tag**: *New Branch from Here…*, *New Tag Here…*, *Delete Tag …* (hỏi trước).
- Xóa chỉ **trên máy**: tag đã đẩy lên server vẫn còn ở đó (xóa trên server: bước 37b).
- Tạo / xóa xong: panel, History (nhãn tag trên graph) tự tải lại.
- Tag mới **chỉ ở máy bạn** cho tới khi được đẩy lên (Push thường không đẩy tag; bước 37b).

## Lệnh git

| Việc | Lệnh |
|---|---|
| Danh sách | `git for-each-ref --sort=-creatordate --format=%(refname)%1f%(objecttype)%1f%(objectname)%1f%(*objectname)%1f%(contents:subject) refs/tags` |
| Tạo lightweight | `git tag -- <tên> <commit>` |
| Tạo annotated | `git tag --annotate --file=- -- <tên> <commit>` (message qua stdin) |
| Xóa | `git tag --delete -- <tên>` |

- **`%(objecttype)`**: `commit` = lightweight, `tag` = annotated; với annotated, commit nằm ở **`%(*objectname)`** (dấu `*` = "nhìn xuyên qua" đối tượng tag tới thứ nó trỏ tới).
- Tên được kiểm tra trước: không rỗng, không bắt đầu bằng `-`, đúng luật tên ref (`git check-ref-format refs/tags/<tên>`), chưa có.
- Message qua **stdin** (`--file=-`), như commit message: không bao giờ là tham số dòng lệnh.
- Điểm đặt tag: commit id (kiểm tra là hex) hoặc tên ref đầy đủ (phải tồn tại); không có = commit hiện tại.

## File

| File | Việc |
|---|---|
| `src-tauri/src/git/tags.rs` (mới) | `list`, `create`, `delete`, `check_name` + 3 test |
| `src-tauri/src/git/branches.rs`, `models.rs` | `BranchList.tags`, `TagInfo` |
| `src-tauri/src/commands/tag.rs` (mới), `lib.rs` | `create_tag`, `delete_tag` |
| `src/api/tag.ts` (mới), `src/types/branches.ts` | Hàm gọi, `TagInfo` |
| `src/components/TagDialog.vue` (mới) | Hộp thoại New Tag |
| `src/components/branchMenus.ts` | `askNewTag`, `showTagMenu`, xóa tag; *Create Tag Here…* trong History |
| `src/components/BranchPanel.vue` | Nhóm Tags |
| `src/views/RepoView.vue`, `src/appMenu.ts`, `src/stores/menuCommands.ts`, `src/stores/dialogs.ts`, `src/App.vue` | Branch → New Tag… (⇧⌘T) |

## Khái niệm
- **`*` trong format của for-each-ref** (`%(*objectname)`): giá trị của thứ mà đối tượng tag trỏ tới, không phải của chính đối tượng tag.
- **`match` trên `&str`** (`match kind { "tag" => …, "commit" => …, _ => "" }`): so khớp chuỗi trực tiếp, như `switch` trên String của Java.

## Cách thử
App dev tự build lại phần Rust; bấm ⇧⌘R nếu giao diện chưa đổi.

| # | Làm | Mong đợi |
|---|---|---|
| 1 | Panel Branches | Có nhóm Tags (hoặc "No tags.") |
| 2 | + trên dòng Tags → `test-1`, không message → Create | `◇ test-1` xuất hiện; History có nhãn `test-1` ở commit hiện tại |
| 3 | History → chuột phải một commit cũ → Create Tag Here… → `v0.1`, có message | `◆ v0.1`; di chuột thấy message |
| 4 | Tên trùng / có dấu cách / bắt đầu bằng `-` | Lỗi trong hộp thoại |
| 5 | Chuột phải tag → New Branch from Here… | Tạo branch tại commit của tag |
| 6 | Chuột phải tag → Delete Tag… → Delete | Tag biến mất (chỉ trên máy) |
| 7 | ⇧⌘T | Hộp thoại New Tag at the current commit |
