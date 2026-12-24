# Dashboard UI consistency — Design

Ngày: 2026-12-24. Nguồn: bản review UI từng màn, đã đối chiếu lại với code tại `1d13ee19`.

## Mục tiêu

Đưa interaction của các màn dashboard về một chuẩn, sửa các lỗi thật tìm thấy khi review. Giữ nguyên ngôn ngữ thiết kế Pathmode (`docs/design/pathmode/`): không đổi màu, font, grid hay khung sidebar/header.

## Yêu cầu theo màn

### S1. Shell và primitive dùng chung
- Toast không che nút trên header (cao 64px). Lỗi được screen reader đọc ngay (`role="alert"`), loại khác đọc lịch sự (`role="status"`).
- Header không remount khi đổi route: badge gateway không nháy về trạng thái trống. Health vẫn được kiểm tra lại sau mỗi lần đổi route; menu Profile vẫn tự đóng khi đổi route.
- Sidebar mobile: Escape đóng, focus vào sidebar khi mở và về nút menu khi đóng. Từ breakpoint `lg` trở lên không có gì bị ảnh hưởng.
- Có link "Skip to content" là phần tử focus đầu tiên.
- `Drawer` có hành vi dialog như `Modal`: `role="dialog"`, `aria-modal`, tên từ title, giữ focus bên trong, trả focus khi đóng. Phím mà editor bên trong đã tự xử lý thì drawer không cướp.
- `ConfirmModal` hiển thị đúng xuống dòng trong `message`.
- Breadcrumb của trang chi tiết CLI tool hiện `CLI Tools / <tên tool>`.

### S2. Hộp thoại native
- Không còn `alert()`/`confirm()` trong `src/`. Thông báo đi qua `useNotificationStore`; xác nhận đi qua `ConfirmModal`.
- Lỗi thuộc về một form đang mở thì hiện ngay trong form đó, không chỉ toast.
- Nội dung thông báo giữ nguyên, kể cả các chuỗi đang bọc `translate()`.

### S3. Providers
- Bật/tắt provider là optimistic. Request nào lỗi thì connection đó trở về trạng thái cũ và có toast lỗi nêu số lượng; request thành công giữ trạng thái mới.

### S4. Endpoint & Key
- **Bảo mật:** bật Tunnel và bật Tailscale dùng chung một điều kiện: yêu cầu login, đã đổi mật khẩu mặc định, đã bật Require API key. Không đường bấm nào bỏ qua điều kiện này, kể cả bấm lại sau khi đã có lỗi.
- Chọn Tunnel/Tailscale khi chưa có URL thì có nút Enable ngay tại chỗ, dùng đúng handler của tile. Đang kết nối thì không hiện Enable.
- Quick start cho chọn API key và model có thật. Màn hình luôn hiện key đã che; nút Copy chép lệnh với key thật. Lệnh chép ra phải an toàn với dấu nháy đơn.
- Khi hệ thống tự tạo "Default Key" thì báo cho người dùng.

### S5. Combo
- Nhãn "Name" đổi thành "Display name"; "Alias" giữ tên và có hint "Model name clients send". Áp dụng cho cả editor và modal tạo mới.
- Tạo combo lỗi (server hoặc mạng) hiện lỗi trong modal, modal không đóng, dữ liệu nhập còn nguyên.
- Xoá combo lỗi thì có toast lỗi. Xoá xong focus về ô lọc combo, không rơi về `body`.

### S6. Proxy Pools
- Bốn modal deploy relay (Vercel, Cloudflare, Deno, Netlify) dùng chung một component, giữ nguyên nội dung hướng dẫn, trường nhập, endpoint và payload của từng nền tảng.
- Batch import: dòng sai hiện danh sách lỗi ngay dưới textarea, không dùng toast; lỗi biến mất khi sửa nội dung. Không in lại nội dung dòng vì có thể chứa mật khẩu.
- Form tạo/sửa: URL sai hiện lỗi tại ô nhập. Khi sửa mà không đổi URL thì không validate lại, để pool cũ vẫn lưu được.
- Nhập `host:port:user:pass` vào form được chuyển sang URL như batch import.
- Lỗi mạng khi lưu, deploy có toast. Health check dừng khi rời trang.

### S7. Translator
- Lỗi hiện bằng toast.
- Nhận diện provider/format sau khi gõ được debounce 500ms; kết quả của lần gõ cũ không ghi đè lần mới. Nội dung không phải JSON không gửi request.
- Lưu file thất bại thì có toast; không chặn bước kế tiếp.
- Mỗi panel báo trạng thái nội dung: `Empty`, `Loaded`, `Edited`.
- Trên màn hẹp, chạy xong một bước thì panel kế tiếp được cuộn vào tầm nhìn từ đầu panel.

### S8. Usage
- Thanh tab có Overview, Logs, Details; tab đang mở luôn được đánh dấu.
- Danh sách kỳ thời gian có một nguồn; bỏ bộ chọn kỳ không dùng tới trong `UsageStats`.
- Các hàm format số dùng chung một file. Số hiển thị không đổi.
- Biểu đồ có tên cho screen reader; công tắc auto-refresh của log dùng `Toggle` chung; header bảng Details dính khi cuộn dọc bảng.

### S9. Console Log
- Chỉ tự cuộn khi người dùng đang ở cuối. Khi đã cuộn lên, có nút "Jump to latest".
- Mất kết nối stream mà trình duyệt đang tự nối lại thì hiện "Reconnecting"; đã đóng hẳn thì hiện "Disconnected".
- Nhãn "Lines / min" phản ánh đúng cách tính.

### S10. Skills, CLI Tools, Settings
- Gõ tên trong form New skill không crash; không còn tên chưa khai báo nào trong `src/`.
- Trang chi tiết skill có một `h1` và một link quay lại.
- Đường dẫn thư viện skill nằm trên một dòng, copy được.
- CLI Tools: nút chính (primary) chỉ dành cho tool đã phát hiện trên máy hoặc đã nối; tool khác dùng kiểu secondary. Chưa quét thì ghi "Not scanned"; quét lỗi thì vẫn là "Unknown".
- Form đổi mật khẩu: label gắn với input, có `autoComplete` đúng; thông báo kết quả được screen reader đọc.

### S11. Pricing
- Hiện trạng: `/dashboard/settings/pricing` nằm ngoài shell, không có link vào, bảng luôn trống vì `PROVIDER_PRICING` rỗng.
- Trang nằm trong shell, có mục "Pricing" trong nhóm System của sidebar. URL giữ nguyên.
- Trang quản lý **override giá**: danh sách override, thêm, sửa, xoá từng dòng, xoá tất cả (có xác nhận).
- Khi thêm: chọn provider (gửi đúng id thô, không phải tên hiển thị), nhập model; giá được điền sẵn từ giá đang áp dụng nếu có.
- Ô giá xoá trắng và gõ `0.` được. Ô bắt buộc (input, output) để trống hoặc số âm thì báo lỗi, không gửi. Ô tuỳ chọn để trống thì không gửi trường đó, và UI phân biệt trống với `0`.
- Lưu chỉ gửi dòng đang sửa.
- API pricing không đổi.

## Ngoài phạm vi

- Basic Chat: đang ẩn khỏi sidebar.
- Đổi route `/dashboard/profile`, chia tab cho Settings, đổ đầy i18n.
- Tách nhỏ toàn bộ `EndpointPageClient.js`, gộp `ModelItem` với `SortableModelRow`: refactor không đổi trải nghiệm.
- Nút chuyển kind trong Media Providers: các provider media đã được gộp vào trang Providers từ `ce1ccc33`.
- Kiểm tra điều kiện bảo mật ở phía server cho `/api/tunnel/*`: CLI cũng gọi các route này, cần thiết kế riêng.

## Nhận định trong review đã bỏ vì không đúng

- "Import skill" crash: chỉ New skill crash, khi gõ ký tự đầu tiên.
- Console Clear cần xác nhận: nút này chỉ xoá view.
- Nút theme ở header hiển thị sai khi theme là system: nút dùng theme đã resolve.
- Bảng giá có hàng trăm model.
