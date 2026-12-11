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
5. Bấm icon Voca trên tab đang đọc rồi chọn **Phân tích trang bằng AI**. Bạn cũng có thể bấm chuột phải và chọn **Phân tích trang bằng AI với Voca**. AI chia câu thành các nhóm có nghĩa, chọn từ riêng lẻ hoặc cả cụm, và giải nghĩa theo ngữ cảnh. Backend đối chiếu với kho của bạn để tô bốn màu cấp độ cho mục đã lưu và màu tím cho mục chưa có.
6. Rê chuột trên phần tô màu để xem nhanh. Bấm vào chữ hoặc nhấn Enter khi đang chọn chữ bằng bàn phím để mở popup chi tiết. Popup có nghĩa Việt, ngữ cảnh hoặc ví dụ, và phát âm bằng giọng của Chrome. Bạn có thể đổi cấp độ hoặc mở thẻ đã lưu trong Voca Web. Với mục mới, **Thêm vào Voca** điền sẵn từ và nghĩa vào form, còn **Lưu là đã thuộc** lưu ngay khi đã có nghĩa Việt.
7. Dùng **Hiện nghĩa Việt** để bật tắt chú thích dưới chữ. **Hiện đánh dấu** có thể ẩn và hiện lại kết quả hiện có trên tab. **Tắt trên tab** gỡ các đánh dấu. **Chỉ tô màu kho từ** hoặc menu chuột phải **Tô màu từ Voca trên trang này** so khớp cục bộ các thẻ đã lưu. Công tắc **Nút thêm khi bôi đen** bật tắt nút nổi chuyển vùng chọn vào form lưu thẻ.

Máy chủ mặc định là `https://voca.thaonv.art`. Máy chủ riêng dùng HTTPS, ví dụ `https://voca.example.com`. Backend phát triển cũng có thể dùng `http://localhost:22052` hoặc `http://127.0.0.1:22052`. Lệnh `npm run build:local` tạo bản `dev-dist` với localhost làm địa chỉ mặc định.

Chế độ AI cần backend có `POST /api/reading/analyze-page` và đã cấu hình LLM. Extension gửi HTML của DOM hiện tại trong tab, gồm cả `head` và `body`. Backend trích văn bản, chia lô và trả kết quả theo vị trí để extension gắn lại vào DOM hiện tại. Mỗi lần phân tích hỗ trợ tối đa 8 MiB HTML và 100.000 ký tự văn bản có thể đọc. Trang hệ thống của Chrome và tài liệu bên trong iframe nằm ngoài phạm vi phân tích. Nội dung ẩn, biểu mẫu và vùng chỉnh sửa nằm ngoài phần chữ được đánh dấu. Cụm từ đi qua thẻ inline như chữ đậm vẫn được tô và thao tác như cùng một cụm.

## Dữ liệu

Extension tải từ, cấp độ, nghĩa và dữ liệu phát âm hoặc ví dụ có sẵn từ kho của tài khoản Voca. **Chỉ tô màu kho từ** so khớp trên tab trong Chrome. Khi bấm **Phân tích trang bằng AI**, toàn bộ HTML của tab được gửi tới backend Voca. Backend đọc HTML trong bộ nhớ và chỉ gửi phần văn bản cần phân tích tới nhà cung cấp AI đã cấu hình. Các nút lưu gửi từ hoặc cụm đã chọn và nút đổi cấp độ cập nhật thẻ qua backend Voca. Token và danh sách mục vừa thêm lưu trong bộ nhớ phiên của extension. Đăng xuất xóa phiên và các đánh dấu đang bật.
