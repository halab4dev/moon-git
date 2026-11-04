# Bước 38 — Tự build cho mọi hệ điều hành bằng GitHub Actions

## Mục tiêu
Tauri không cross-compile được: bộ cài cho macOS phải build trên máy Mac, bộ cài cho Windows phải build trên máy Windows. GitHub Actions cho mượn máy ảo của cả ba hệ điều hành, nên một workflow có thể build tất cả cùng lúc.

## File mới
- `.github/workflows/build.yml`: GitHub tự đọc mọi file trong `.github/workflows/`.

## Workflow chạy khi nào
| Cách chạy | Kết quả |
|---|---|
| Push một tag `v…` (ví dụ `v1.0.0`) | Tạo một **GitHub Release dạng nháp**, nội dung lấy từ `CHANGELOG.md`, rồi build và gắn bộ cài vào Release đó. Bạn xem lại rồi bấm Publish |
| Tab Actions → Build → **Run workflow** (`workflow_dispatch`) | Chỉ build; tải bộ cài ở mục **Artifacts** của lần chạy (GitHub giữ có thời hạn) |

## Cấu trúc file (so với Java)
Một workflow giống một pipeline Jenkins hay một chuỗi lifecycle của Maven:
- `on:` là lúc pipeline được kích hoạt.
- `jobs.build` là một job; `steps` là các bước chạy lần lượt.
- `strategy.matrix` nhân job lên bốn bản chạy song song, mỗi bản trên một máy:

| `name` | Máy | Tham số build |
|---|---|---|
| macos-apple-silicon | macos-latest | `--target aarch64-apple-darwin` |
| macos-intel | macos-latest | `--target x86_64-apple-darwin` (máy Mac ARM build ra bản Intel được) |
| linux | ubuntu-22.04 | — |
| windows | windows-latest | — |

- `fail-fast: false`: một hệ điều hành lỗi thì các bản còn lại vẫn build tiếp.
- `${{ … }}`: biểu thức của GitHub, giống `${…}` trong file cấu hình của Spring.

**Vì sao chọn Ubuntu 22.04 thay vì bản mới nhất:** file chạy được liên kết với thư viện `glibc` của máy build. Build trên bản cũ thì chạy được trên bản mới hơn; ngược lại thì không.

## Các bước trong job
1. `actions/checkout`: lấy code về máy ảo.
2. Chỉ trên Linux: `apt-get install` các thư viện mà README đã liệt kê (webkit2gtk…), thêm:
   - `libdbus-1-dev`, cho keyring (Secret Service);
   - `patchelf`, để đóng gói AppImage.
3. Cài pnpm 10, Node 22 (Vite cần Node 20.19 trở lên) và Rust stable. Máy Mac được thêm cả hai target ARM và Intel.
4. `swatinem/rust-cache`: giữ lại các thư viện Rust đã biên dịch giữa các lần chạy. Lần đầu mất khoảng 15–20 phút, các lần sau nhanh hơn nhiều.
5. `pnpm install --frozen-lockfile`: cài đúng phiên bản trong `pnpm-lock.yaml`, giống `mvn` với các phiên bản đã khóa.
6. `tauri-apps/tauri-action`: action chính thức của Tauri.
   - Action này chạy `pnpm tauri build`.
   - Khi có `releaseId` (tức là chạy theo tag), action gắn bộ cài vào Release mà job `create-release` đã tạo.
   - `__VERSION__` được thay bằng `version` trong `tauri.conf.json`.
7. `actions/upload-artifact`: lưu bộ cài (`.dmg`, `.deb`, `.rpm`, `.AppImage`, `.msi`, `.exe`) vào mục Artifacts.

## Thư viện / action mới

| Action | Dùng để làm gì |
|---|---|
| `tauri-apps/tauri-action` | Build và gắn bộ cài vào Release. Do chính nhóm Tauri làm, nên tự lo phần đóng gói theo từng hệ điều hành |
| `pnpm/action-setup`, `actions/setup-node`, `dtolnay/rust-toolchain`, `swatinem/rust-cache` | Các action cài đặt môi trường phổ biến nhất cho dự án pnpm + Rust |

Không có thư viện nào mới được thêm vào chính app.

## Bảo mật
- `permissions: contents: write` là quyền duy nhất workflow có, đủ để tạo Release.
- `GITHUB_TOKEN` do GitHub tự cấp cho mỗi lần chạy, hết hạn khi chạy xong. Không cần lưu token nào.

## Giới hạn
- **App chưa được ký:**
  - macOS sẽ báo "damaged" / "unidentified developer". Cách mở: chuột phải → Open, hoặc chạy `xattr -cr`.
  - Windows SmartScreen sẽ cảnh báo.
  - Muốn ký thì cần chứng chỉ Apple Developer (99 USD/năm) và chứng chỉ code signing cho Windows. Để sau.
- **Windows:** code đã có các nhánh `#[cfg(not(unix))]`, nhưng app chưa được thử trên Windows. Bản Windows build được nhưng có thể còn lỗi.
- **Test:** workflow chỉ build, chưa chạy `cargo test` / `pnpm test`. Có thể thêm sau.

## Job `create-release` và CHANGELOG
- Job này chỉ chạy khi có tag (`if: github.ref_type == 'tag'`), và chạy **trước** bốn job build (`needs: create-release`).
- Chỉ một job tạo Release, nên bốn job build song song không bao giờ tạo ra hai bản nháp trùng nhau.
- Job này làm ba việc:
  1. **Kiểm tra version:** tag `v1.0.0` phải khớp với `version` trong `tauri.conf.json`. Nếu lệch, lần chạy dừng ngay, không tốn thời gian build.
  2. **Lấy nội dung:** `awk` cắt phần nằm giữa dòng `## [1.0.0] - …` và tiêu đề `## [` kế tiếp trong `CHANGELOG.md`. Nếu không có phần đó thì báo lỗi.
  3. **Tạo Release nháp:** gọi API của GitHub bằng `gh api`, lấy `id` của Release rồi đưa ra `outputs`.
- Job `build` đọc `id` đó qua `needs.create-release.outputs.id`. Cơ chế này giống truyền giá trị trả về của một bước sang bước sau.
- `if: !failure() && !cancelled()` ở job `build`:
  - khi chạy bằng tay, job `create-release` bị **bỏ qua** (skipped), build vẫn chạy;
  - khi job `create-release` **lỗi**, build không chạy.
  - Nếu không có dòng này, GitHub mặc định không chạy job phụ thuộc vào một job đã bị bỏ qua.

## CHANGELOG.md
- Viết theo chuẩn [Keep a Changelog](https://keepachangelog.com): mỗi version là một mục `## [x.y.z] - ngày`.
- Version theo **Semantic Versioning**:
  - `MAJOR.MINOR.PATCH`;
  - sửa lỗi thì tăng PATCH;
  - thêm tính năng thì tăng MINOR;
  - thay đổi phá vỡ cách dùng cũ thì tăng MAJOR.
  - Cách đánh số này giống version của thư viện Maven.
- Version phải giống nhau ở ba chỗ:
  - `package.json`
  - `src-tauri/tauri.conf.json`: cái thật sự hiện trong app, ở About và trong tên bộ cài.
  - `src-tauri/Cargo.toml`
- Bản đầu tiên: **1.0.0**.

## Cách phát hành một version mới
1. Thêm một mục mới `## [1.1.0] - YYYY-MM-DD` ở trên cùng, ghi các thay đổi.
2. Nâng version ở ba file trên.
3. Commit, rồi chạy `git tag v1.1.0 && git push origin main v1.1.0`.
4. Vào Releases, xem bản nháp, rồi bấm Publish.

## Cách thử
1. Commit rồi push lên GitHub.
2. Vào trang repo → tab **Actions** → **Build** → **Run workflow**.
3. Chờ cả bốn job có dấu ✅, rồi tải các file trong mục **Artifacts**.
4. Khi muốn phát hành: `git tag v1.0.0 && git push origin v1.0.0`. Vào **Releases**, xem bản nháp, rồi bấm Publish.
