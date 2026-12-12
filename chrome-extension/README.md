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

1. Bấm biểu tượng Voca trên thanh công cụ hoặc nhấn **Alt + Shift + V** (macOS **⌥ ⇧ V**) và đăng nhập. Nếu phím tắt đã được dùng, đặt lại tại `chrome://extensions/shortcuts`. Chrome giữ phiên cho tới khi bạn đăng xuất, đổi máy chủ hoặc đóng trình duyệt.
2. Bôi đen một từ hoặc cụm rồi mở Voca để điền sẵn nội dung và nhận diện ngôn ngữ. Bạn cũng có thể gõ trực tiếp. Nhấn **Enter** để lưu bằng AI hoặc chọn **Nhập nghĩa** để lưu tay. Nhấn biểu tượng bảng bên để tiếp tục chỉnh thẻ khi đọc. Menu chuột phải **Thêm vào Voca** mở thẳng bảng bên.
3. Chọn **Tô màu kho từ** để so khớp ngay trên máy. Khi muốn tra theo ngữ cảnh, chọn **Phân tích trang bằng AI**. Kết quả hiện ngay trên trang khi từng phần hoàn tất. Bấm **Dừng** trong bảng bên để giữ phần đã nhận và dừng chờ phần còn lại. Cả hai chế độ đều có trong menu chuột phải trên trang.
4. Rê chuột lên từ được tô để xem nghĩa và nghe phát âm. Bấm vào từ để xem ví dụ, đổi cấp độ hoặc mở thẻ trong Voca. Với bàn phím, bật duyệt bằng con trỏ qua **F7**, đặt con trỏ vào từ rồi nhấn **Enter**. Nhấn **Esc** để đóng. Với từ màu tím đã có nghĩa, **Lưu từ** thêm ngay vào kho, **Đã thuộc** lưu ở mức cao nhất và nút bút chì mở thẻ để chỉnh trước khi lưu.
5. Khi đang bật chế độ đọc, bôi đen từ để **Lưu bằng AI**, chỉnh bằng nút bút chì hoặc **Mở thẻ** nếu đã lưu. Mở Voca để bật hoặc tắt **Đánh dấu từ**, **Hiện nghĩa Việt** dưới chữ khi có chỗ, hoặc **Nút lưu khi bôi đen**. Chọn **Tắt trên tab** để gỡ chế độ đọc.

Mục **Cài đặt** chứa tài khoản và máy chủ. Bạn cũng có thể chọn **Đổi máy chủ** ở màn đăng nhập. Nhập URL gốc, chọn **Lưu và kiểm tra** rồi cấp quyền cho địa chỉ đó khi Chrome hỏi. Extension xác nhận qua `/v1/health` và nhớ địa chỉ khi mở lại Chrome.

Máy chủ mặc định là `https://voca.thaonv.art`. Máy chủ riêng dùng HTTPS, ví dụ `https://voca.example.com`. Backend phát triển cũng có thể dùng `http://localhost:22052` hoặc `http://127.0.0.1:22052`. Lệnh `npm run build:local` tạo bản `dev-dist` với localhost làm địa chỉ mặc định.

Chế độ AI dùng `POST /api/reading/analyze-page` và cần cấu hình nhà cung cấp AI trên Voca. Bản backend 2.6.1 chia văn bản thành các lô tối đa 2.000 ký tự hoặc 32 đoạn, mặc định chạy song song hai lô trên mỗi trang. Mỗi lô có thể hoàn tất theo thứ tự khác với bài viết. Extension dùng vị trí gốc để đánh dấu đúng cả cụm từ đi qua nhiều thẻ định dạng.

Mỗi trang có tối đa 100.000 ký tự văn bản, 128 lô và 15 phút phân tích. Thời gian chờ mặc định cho một lô là 120 giây. Nếu một phần bị lỗi, kết quả đã nhận vẫn hiển thị. Khi nhà cung cấp giới hạn yêu cầu hoặc từ chối xác thực, Voca ngừng gửi thêm lô. Những yêu cầu đã gửi có thể vẫn tính phí. Trang hệ thống của Chrome và nội dung bên trong iframe nằm ngoài phạm vi phân tích.

## Dữ liệu

Extension tải từ, cấp độ, nghĩa và dữ liệu phát âm hoặc ví dụ có sẵn từ kho của tài khoản Voca. **Chỉ tô màu kho từ** so khớp trên tab trong Chrome. Khi bấm **Phân tích trang bằng AI**, extension đóng gói phần chữ trong vùng đọc và dấu vị trí thành một đoạn HTML nhỏ gửi tới Voca. Mã script, trường nhập liệu và các phần tử ẩn bị loại khỏi dữ liệu này. Voca gửi các đoạn văn bản theo lô tới nhà cung cấp AI đã cấu hình. Các nút lưu gửi từ hoặc cụm đã chọn và nút đổi cấp độ cập nhật thẻ qua backend Voca. Token và danh sách mục vừa thêm lưu trong bộ nhớ phiên của extension. Đăng xuất xóa phiên và các đánh dấu đang bật.
