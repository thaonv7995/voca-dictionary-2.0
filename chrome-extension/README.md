# Voca Dictionary trên Chrome

Extension Manifest V3 cho Chrome 116 trở lên. Thêm từ hoặc cụm từ English và 中文 vào cùng tài khoản Voca, sau đó dùng kho từ để tô màu và hiện nghĩa Việt trên các trang đang đọc.

## Cài đặt

```sh
cd chrome-extension
npm ci
npm test
npm run build
```

Mở `chrome://extensions`, bật **Developer mode** và chọn **Load unpacked** với thư mục `chrome-extension/dist`. Nếu đã nạp phiên bản trước từ thư mục này, chọn **Reload** để cập nhật.

Workflow **Chrome extension** build và đóng gói `voca-chrome.zip` trong GitHub Actions. Để cài bản ZIP nội bộ, giải nén trước khi dùng **Load unpacked**.

## Sử dụng

1. Bấm icon Voca. Nếu dùng máy chủ riêng, chọn **Đổi máy chủ** ngay ở màn đăng nhập hoặc mở nút **Máy chủ Voca** trên thanh đầu. Nhập URL gốc, bấm **Lưu và kiểm tra** rồi cấp quyền cho địa chỉ đó khi Chrome hỏi. Extension xác nhận giao tiếp qua `/v1/health` trước khi lưu. Địa chỉ được nhớ khi mở lại Chrome.
2. Đăng nhập. Chrome giữ phiên cho tới khi đăng xuất, đổi máy chủ, hoặc đóng trình duyệt.
3. Bôi đen một từ hoặc cụm từ, bấm chuột phải và chọn **Thêm vào Voca**. Bạn cũng có thể nhập tay trong side panel.
4. Chọn ngôn ngữ và cách lưu. **Tạo thẻ bằng AI** dùng cấu hình AI của Voca. **Nhập nghĩa và lưu** tạo thẻ từ nghĩa Việt đã nhập.
5. Mở side panel trên trang đang đọc rồi chọn **Phân tích trang bằng AI**. AI chia câu thành các nhóm có nghĩa, chọn từ riêng lẻ hoặc cả cụm, và giải nghĩa theo ngữ cảnh. Backend đối chiếu với kho của bạn để tô bốn màu cấp độ cho mục đã lưu và màu tím cho mục chưa có. Rê chuột trên phần tô màu để xem trạng thái, nghĩa Việt và đoạn chứa từ. Popup của mục chưa lưu có nút **Thêm vào Voca**.
6. Dùng **Hiện nghĩa Việt** để bật tắt chú thích dưới chữ và **Tắt trên tab** để gỡ đánh dấu. **Chỉ tô màu kho từ** hoặc menu chuột phải **Tô màu từ Voca trên trang này** so khớp cục bộ các thẻ đã lưu. Công tắc **Nút thêm khi bôi đen** bật tắt nút nổi chuyển vùng chọn vào form lưu thẻ.
7. Thẻ vừa tạo có liên kết mở trong Voca Web. Các ứng dụng Voca khác sẽ thấy thẻ khi tải lại kho từ của cùng tài khoản.

Máy chủ riêng dùng HTTPS, ví dụ `https://voca.example.com`. Backend phát triển cũng có thể dùng `http://localhost:22052` hoặc `http://127.0.0.1:22052`. Lệnh `npm run build:local` tạo bản `dev-dist` với localhost làm địa chỉ mặc định.

Chế độ AI cần backend có `POST /api/reading/analyze` và đã cấu hình LLM. Extension đọc vùng nội dung chính của trang và chia theo đoạn để gửi từng lô, tối đa 100.000 ký tự cho một lần phân tích. Công tắc nghĩa giữ nghĩa ngay dưới chữ kể cả khi đã rời popup. Trang hệ thống của Chrome, nội dung trong iframe, văn bản ẩn, biểu mẫu và vùng chỉnh sửa được bỏ qua. Các phần từ vắt qua đánh dấu inline như chữ đậm vẫn giữ trạng thái của cùng một cụm.

## Dữ liệu

Extension tải từ, cấp độ và nghĩa Việt từ kho của tài khoản Voca. **Chỉ tô màu kho từ** so khớp trên tab trong Chrome. Khi bấm **Phân tích trang bằng AI**, extension gửi văn bản đọc được tới backend Voca, rồi backend gửi nội dung đó tới nhà cung cấp AI đã cấu hình. Luồng **Thêm vào Voca** gửi từ hoặc cụm đã xác nhận. Token và danh sách mục vừa thêm lưu trong bộ nhớ phiên của extension. Đăng xuất xóa phiên và các đánh dấu đang bật.
