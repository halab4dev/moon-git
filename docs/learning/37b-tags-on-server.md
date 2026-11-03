# Bước 37b — Đẩy tag lên server, xóa tag trên server

*Tiếp 37a.*

## Trạng thái
- `cargo test`: 249/249 (thêm 3 test). `cargo clippy`: sạch. `pnpm build`: OK.
- Bạn đã thử Push tag, OK. Đã commit (2026-11-03).

## Vì sao cần
**Push thường không gửi tag.** Tag tạo trên máy chỉ nằm trên máy cho tới khi được đẩy riêng. GitHub dùng tag trên server để tạo Releases.

## Giao diện
**Chuột phải một tag** (panel Branches → Tags):

```
New Branch from Here…
New Tag Here…
──────────
Push to origin
──────────
Delete Tag v1.0…            ← chỉ trên máy (37a)
Delete Tag on origin…       ← trên server (hỏi trước)
```

**Chuột phải dòng "Tags"**: *New Tag at the Current Commit…*, *Push All Tags to origin*.

- Repo có **nhiều remote**: mỗi mục thành menu con (*Push to ▸ origin / upstream*). Không có remote: mục bị mờ.
- **Push to origin**: gửi đúng tag đó (`refs/tags/<tên>`, nên không bao giờ nhầm với branch cùng tên).
- **Push All Tags**: gửi mọi tag còn thiếu trên server.
- **Delete Tag on origin…**: hỏi trước ("người đã fetch vẫn giữ bản sao; tag trên máy vẫn còn"), rồi xóa trên server.
- **Đang chạy**: ngay trên **dòng của tag** (hoặc dòng "Tags" với Push All Tags) hiện tiến trình ("Pushing…", "Writing objects 45%") và nút **Cancel**, thay cho mã commit. Xong thì dòng trở lại bình thường, **không có popup** (bản đầu có popup "Pushed …", bạn thấy thừa nên bỏ). Lỗi vẫn hiện trong hộp thoại như các thao tác branch khác. Chỉ một thao tác tag trên server chạy một lúc.
- Server đòi đăng nhập (HTTPS): hộp thoại Sign in như Push (bước 13b).
- Server **đã có tag cùng tên ở commit khác**: báo "The server already has a tag with this name, on another commit. Tags are not overwritten: delete it on the server first, or use another name." Git không ghi đè tag, MoonGit cũng không (không có force).

## Sửa sau khi bạn thử
- Nút **Cancel** trên dòng tag hiện **trắng, không chữ**: dòng đang được chọn (chuột phải chọn nó) có chữ trắng, mà mọi nút trong app lấy màu chữ theo chỗ chứa (`color: inherit` trong `styles.css`) → chữ trắng trên nút trắng. Sửa: nút này có màu chữ / nền / viền riêng; dòng tiến trình trên dòng đang chọn cũng chuyển sang chữ trắng cho đọc được. Nút giờ **màu đỏ** (chữ đỏ, nền đỏ nhạt) với **icon ✕ đỏ** như nút Cancel trên thanh công cụ khi Push (bạn yêu cầu).

## Icon tag
Danh sách tag và nhãn tag trên graph History dùng **icon tag** (hình cái nhãn treo, màu vàng đậm) thay cho ◆ / ◇:
- **tô đặc** = annotated (có message), **chỉ viền** = lightweight (trong panel);
- trên History: icon nhỏ đặt trước tên tag trong nhãn.

## Lệnh git

| Việc | Lệnh |
|---|---|
| Đẩy một tag | `git push --progress -- origin refs/tags/v1.0` |
| Đẩy mọi tag | `git push --progress --tags -- origin` |
| Xóa trên server | `git push --progress --delete -- origin refs/tags/v1.0` |

- Remote phải là remote git biết (`git remote`): giá trị như `--force` không lọt vào được.
- Lỗi `[rejected] … (already exists)` được nhận ra trong `operations.rs` (cạnh lỗi "fetch first" của Push).

## File

| File | Việc |
|---|---|
| `src-tauri/src/git/tags.rs` | `push`, `delete_on_server`, `check_remote` + 3 test |
| `src-tauri/src/git/operations.rs` | Câu báo cho tag đã có trên server |
| `src-tauri/src/commands/tag.rs`, `lib.rs` | `push_tag`, `delete_server_tag` |
| `src/api/tag.ts` | `pushTag`, `deleteServerTag` |
| `src/components/branchMenus.ts` | Mục Push / Delete on server (`TagServerActions`: panel tự chạy), `perRemote`, `showTagsGroupMenu`, xác nhận xóa trên server |
| `src/components/BranchPanel.vue` | Menu dòng Tags; `runTagOperation`: tiến trình + Cancel trên dòng tag; icon tag |
| `src/components/AppIcon.vue` | icon `tag`, `tagLight` |
| `src/components/CommitList.vue` | icon tag trong nhãn tag ở History |

## Khái niệm
- **Giao việc chạy cho component sở hữu giao diện** (`TagServerActions`): menu chỉ quyết định *làm gì*, còn panel (nơi vẽ dòng tag) *chạy* và hiện tiến trình ngay tại dòng đó. Giống truyền một callback/listener trong Java.
- **Hàm dựng mục menu theo số lượng** (`perRemote`): 0 remote → mục mờ, 1 → mục thẳng, nhiều → menu con. Gom một chỗ để ba menu dùng chung.

## Cách thử
App dev tự build lại phần Rust; bấm ⇧⌘R nếu giao diện chưa đổi.

| # | Làm | Mong đợi |
|---|---|---|
| 1 | Tạo tag `test-push` → chuột phải → Push to origin | Dòng tag hiện "Pushing…" + Cancel, rồi trở lại bình thường (không popup); trên GitHub: Tags có `test-push` |
| 1b | Nhìn danh sách tag, History | Icon tag (đặc / viền); nhãn tag trên graph có icon |
| 2 | Chuột phải → Delete Tag on origin… → Delete on Server | Tag biến khỏi GitHub; vẫn còn trong panel |
| 3 | Delete Tag test-push… | Biến khỏi panel |
| 4 | Chuột phải "Tags" → Push All Tags to origin | Mọi tag lên GitHub |
| 5 | Tạo tag trùng tên với tag trên server nhưng ở commit khác → Push | Lỗi "already has a tag…" |
