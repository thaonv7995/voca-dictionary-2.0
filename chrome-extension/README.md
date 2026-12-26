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

1. Bấm biểu tượng Voca trên thanh công cụ hoặc nhấn **Alt + Shift + V** (macOS **⌥ ⇧ V**) và đăng nhập. Nếu phím tắt đã được dùng, đặt lại tại `chrome://extensions/shortcuts`. Tùy chọn **Ghi nhớ đăng nhập trên thiết bị này** được bật sẵn. Giữ dấu chọn để Voca khôi phục phiên khi mở lại Chrome. Trên máy dùng chung, hãy bỏ chọn để phiên kết thúc khi đóng hẳn trình duyệt.
2. Bôi đen một từ hoặc cụm rồi mở Voca để điền sẵn nội dung và nhận diện ngôn ngữ. Bạn cũng có thể gõ trực tiếp. Nhấn **Enter** để lưu bằng AI hoặc chọn **Nhập nghĩa** để lưu tay. Nhấn biểu tượng bảng bên để tiếp tục chỉnh thẻ khi đọc. Menu chuột phải **Thêm vào Voca** mở thẳng bảng bên.
3. Chọn **Tô màu kho từ** để so khớp ngay trên máy. Khi muốn tra theo ngữ cảnh, chọn **Phân tích trang bằng AI**. Popup tự đóng và một vòng tiến độ xuất hiện ở góc dưới bên phải trang. Rê chuột lên vòng để xem số phần đã xử lý, bấm vào đó để dừng và giữ phần đã nhận. Kết quả hiện ngay trên trang khi từng phần hoàn tất. Cả hai chế độ đều có trong menu chuột phải trên trang.
4. Rê chuột lên phần được tô để phóng to nhẹ cụm từ và làm đậm nghĩa Việt ngay dưới chữ. Bấm vào cụm từ để mở chi tiết, xem IPA tiếng Anh hoặc Pinyin tiếng Trung nếu có, nghe phát âm, xem ví dụ, lưu từ hoặc đổi cấp độ. Các liên kết trên trang vẫn mở theo cách thông thường. Với bàn phím, bật duyệt bằng con trỏ qua **F7**, đặt con trỏ vào từ rồi nhấn **Enter**. Nhấn **Esc** để đóng. Voca bo tròn nền theo từng dòng. Xanh bạc hà là chưa lưu, cam đào là từ mới, vàng bơ là đang học, xanh da trời là đã biết và xanh lá là đã thuộc. Khi bấm **Lưu từ**, vòng xoay trên nút cho biết Voca đang lưu. Khi lưu thành công, từ mới chuyển sang màu cam đào. Nếu dạng từ trong bài khác dạng gốc, Voca chỉ lưu phiên âm tương ứng với dạng gốc. **Đã thuộc** lưu ở mức cao nhất và nút bút chì mở thẻ để chỉnh trước khi lưu.
5. Khi đang bật chế độ đọc, bôi đen từ để **Lưu bằng AI**, chỉnh bằng nút bút chì hoặc **Mở thẻ** nếu đã lưu. Mở Voca để bật hoặc tắt **Đánh dấu từ**, **Hiện nghĩa Việt** dưới chữ (Voca sẽ tăng khoảng cách giữa các dòng khi cần), hoặc **Nút lưu khi bôi đen**. Chọn **Tắt trên tab** để gỡ chế độ đọc.

Mục **Cài đặt** chứa tài khoản và máy chủ. Bạn cũng có thể chọn **Đổi máy chủ** ở màn đăng nhập. Nhập URL gốc, chọn **Lưu và kiểm tra** rồi cấp quyền cho địa chỉ đó khi Chrome hỏi. Extension xác nhận qua `/v1/health` và nhớ địa chỉ khi mở lại Chrome.

Máy chủ mặc định là `https://voca.thaonv.art`. Máy chủ riêng dùng HTTPS, ví dụ `https://voca.example.com`. Backend phát triển cũng có thể dùng `http://localhost:22052` hoặc `http://127.0.0.1:22052`. Lệnh `npm run build:local` tạo bản `dev-dist` với localhost làm địa chỉ mặc định.

Chế độ AI dùng `POST /api/reading/analyze-page` và cần cấu hình nhà cung cấp AI trên Voca. Bản backend 2.6.3 chia văn bản thành các lô tối đa 2.000 ký tự hoặc 32 đoạn, mặc định chạy song song hai lô trên mỗi trang. Mỗi lô có thể hoàn tất theo thứ tự khác với bài viết. Extension dùng vị trí gốc để đánh dấu đúng cả cụm từ đi qua nhiều thẻ định dạng.

Ở chế độ AI, Voca cũng đối chiếu bài viết với các từ đã lưu, ưu tiên cụm từ đầy đủ khi nhiều mục trùng vị trí. Sau các lô chính, nếu còn khoảng trống dài trong kết quả, backend có thể gửi thêm tối đa một yêu cầu AI cho cả trang (tối đa 1.200 ký tự, có thể tính phí). Lượt bổ sung này vẫn nằm trong giới hạn số lô và bỏ qua khi có lỗi ở lô chính. Sau cùng, extension tìm lại các cụm lặp có nghĩa nhất quán ngay trên máy. Bảng bên chỉ mở khi bạn chọn mở hoặc chỉnh thẻ.

Mỗi trang có tối đa 100.000 ký tự văn bản, 128 lô và 15 phút phân tích. Thời gian chờ mặc định cho một lô là 120 giây. Nếu một phần bị lỗi, kết quả đã nhận vẫn hiển thị. Khi nhà cung cấp giới hạn yêu cầu hoặc từ chối xác thực, Voca ngừng gửi thêm lô. Những yêu cầu đã gửi có thể vẫn tính phí. Trang hệ thống của Chrome và nội dung bên trong iframe nằm ngoài phạm vi phân tích.

## Đọc lại trang đã phân tích

Sau mỗi lần phân tích thành công, Voca lưu kết quả riêng cho từng URL đầy đủ, tài khoản và máy chủ. **Tải lại thường** bằng F5, Ctrl + R hoặc ⌘ R sẽ khôi phục màu, nghĩa Việt và tùy chọn đọc ngay trên máy. Voca không gửi lại nội dung lên AI hoặc tải lại kho từ khi khôi phục. Nếu mở bài trong tab mới hoặc Chrome đã thu hồi quyền đọc tab, bấm biểu tượng Voca để cấp lại quyền. **Tắt trên tab** vẫn giữ bản lưu. Bấm **Dùng bản AI đã lưu** để mở lại.

Voca đối chiếu các đoạn văn với trang hiện tại, kể cả khi phần chữ được chia lại giữa các thẻ HTML. Nếu có đoạn đổi nội dung hoặc số lần xuất hiện của đoạn trùng lặp thay đổi, Voca bỏ qua đoạn đó. **Phân tích lại bằng AI** gửi nội dung mới và chỉ thay bản lưu sau khi phân tích xong. Dừng giữa chừng hoặc lỗi sẽ giữ nguyên bản lưu trước.

Để xóa kết quả của riêng trang đang đọc, chọn **Xóa cache và tải lại**. Voca cũng nhận diện hard reload bằng ⌘ ⇧ R, Ctrl + Shift + R hoặc Ctrl + F5 khi trang nhận được phím tắt. Chrome có thể không chuyển tín hiệu này cho extension, nhất là khi tải lại từ DevTools. Khi đó hãy dùng nút xóa trong Voca. Thao tác này không xóa thẻ từ trong tài khoản.

## Dữ liệu

Extension tải từ, cấp độ, nghĩa và dữ liệu phát âm hoặc ví dụ có sẵn từ kho của tài khoản Voca. **Chỉ tô màu kho từ** so khớp trên tab trong Chrome. Khi bấm **Phân tích trang bằng AI**, extension đóng gói phần chữ trong vùng đọc và dấu vị trí thành một đoạn HTML nhỏ gửi tới Voca. Mã script, trường nhập liệu và các phần tử ẩn bị loại khỏi dữ liệu này. Voca gửi các đoạn văn bản theo lô tới nhà cung cấp AI đã cấu hình. Các nút lưu gửi từ hoặc cụm đã chọn và nút đổi cấp độ cập nhật thẻ qua backend Voca.

Voca không lưu mật khẩu. Access token và danh sách vừa thêm chỉ nằm trong bộ nhớ phiên. Nếu bật ghi nhớ, Voca lưu địa chỉ máy chủ cùng refresh token trong `chrome.storage.local` giới hạn cho các ngữ cảnh tin cậy của extension. Trên bản Chromium chưa hỗ trợ giới hạn này, Voca lưu cặp thông tin đó trong IndexedDB riêng của extension. Mỗi lần làm mới phiên thành công, Voca thay refresh token cũ bằng token mới.

Cache đọc nằm trong IndexedDB riêng của extension. Voca dùng mã băm của máy chủ, ID tài khoản và URL làm khóa. Dữ liệu gồm các đoạn có từ được phân tích, vị trí, nghĩa, ngữ cảnh, cài đặt hiển thị và một bản kho từ dùng chung cho các trang của tài khoản đó. Voca không lưu HTML gốc trong cache. Bản lưu không có thời hạn tự xóa và chỉ dùng được khi đăng nhập đúng tài khoản trên cùng máy chủ. Trang ẩn danh dùng bộ nhớ phiên của Chrome.

Khi kết nối bị gián đoạn, bấm **Thử lại** để khôi phục phiên hoặc **Quên đăng nhập** để xóa thông tin đã nhớ. Nếu máy chủ từ chối refresh token, bạn cần đăng nhập lại. Đăng xuất hoặc đổi máy chủ sẽ xóa thông tin đã nhớ, các mục vừa thêm trong phiên và các đánh dấu đang bật.
