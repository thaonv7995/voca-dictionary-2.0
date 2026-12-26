# Hướng dẫn sử dụng Voca

Trang này bổ sung cho [README](../README.md): kết nối AI chi tiết, cách dùng hằng ngày, cập nhật và sao lưu, 12 ngôn ngữ, câu hỏi thường gặp.

## Kết nối AI

Voca không có sẵn AI bên trong. Bạn dùng tài khoản AI của riêng bạn, và Voca gửi yêu cầu tới đó mỗi khi cần soạn thẻ hay bài luyện.

<p align="center">
  <img src="images/web-settings-ai.png" alt="Màn hình Cài đặt, mục Kết nối AI" width="80%" />
</p>

1. Lấy một **API key** từ nhà cung cấp AI của bạn. Voca dùng được với các dịch vụ theo chuẩn OpenAI.
2. Trong Voca, bấm biểu tượng bánh răng và chọn **Kết nối AI**.
3. Điền ba ô:
   - **Base URL:** địa chỉ của dịch vụ AI, ví dụ `https://api.openai.com/v1`
   - **Model:** tên mô hình, ví dụ `gpt-4o-mini`
   - **API Key:** khóa bạn vừa lấy
4. Bấm **Lưu & kiểm tra kết nối**. Thấy dòng "Kết nối OK" là xong.

Khóa của bạn được mã hóa và lưu trên máy đang chạy Voca, không lưu trong trình duyệt.

**Giọng đọc:** mặc định Voca dùng giọng có sẵn của trình duyệt. Nếu muốn giọng tự nhiên hơn, bạn có thể nối thêm
một dịch vụ đọc văn bản trong **Cài đặt → Giọng đọc**.

## Dùng Voca hằng ngày

1. **Gõ từ bạn vừa gặp** vào ô tìm kiếm. Nếu từ chưa có trong kho, bấm nút **Create**.
2. **Chờ vài giây** để AI soạn thẻ. Thẻ mới xuất hiện trong kho từ của ngôn ngữ đang chọn.
3. **Ôn lại** bằng flashcard, hoặc mở trợ lý AI ở góc dưới bên phải để làm bài luyện.

Trợ lý AI soạn trắc nghiệm, bài đọc, bài báo ngắn và hội thoại từ chính những từ bạn đang học. Bạn cũng có thể hỏi nó về một từ bất kỳ.

![Bài trắc nghiệm do trợ lý AI tạo](images/web-ai-drill.png)

Thẻ tiếng Trung có thêm ô tập viết theo thứ tự nét và phiếu A4 để in ra luyện.

## Cập nhật, dừng và sao lưu

- **Cập nhật lên bản mới:** chạy lại đúng lệnh cài đặt trong [README](../README.md#cài-đặt). Dữ liệu được giữ nguyên.
- **Dừng Voca trên macOS hoặc Linux:** `kill $(cat voca/.voca.pid)`
- **Dừng Voca trên Windows:** `Stop-Process -Id (Get-Content voca\.voca.pid)`
- **Sao lưu dữ liệu:** chạy lần lượt hai lệnh dưới đây. File `voca-backup.sql` sẽ xuất hiện trong thư mục hiện tại.

```bash
docker exec voca-db pg_dump -U voca -f /tmp/voca-backup.sql voca
docker cp voca-db:/tmp/voca-backup.sql .
```

Dữ liệu của bạn nằm trong Docker, ở mục có tên `voca-db`. Xóa mục này là mất toàn bộ từ vựng, nên hãy sao lưu trước.

Lệnh cài đặt tải Voca về thư mục `voca`, dựng nơi lưu dữ liệu và khởi động Voca ở chế độ chạy ngầm.
Sau khi khởi động lại máy, mở Docker Desktop rồi chạy lại lệnh cài đặt để Voca chạy trở lại.

## 12 ngôn ngữ

Lần đầu đăng nhập, Voca hỏi bạn muốn học ngôn ngữ nào. Bạn chọn một hoặc nhiều, và đổi lại bất cứ lúc nào trong
**Cài đặt → Học tập → Ngôn ngữ đang học**. Bỏ chọn một ngôn ngữ chỉ ẩn kho từ đó đi, thẻ không bị xóa.

| Ngôn ngữ | Cách đọc ghi trên thẻ | Thang trình độ |
|----------|-----------------------|----------------|
| English (Tiếng Anh) | Phiên âm IPA | CEFR |
| 中文 (Tiếng Trung) | Pinyin | HSK |
| 日本語 (Tiếng Nhật) | Kana và romaji | JLPT |
| 한국어 (Tiếng Hàn) | Romaja | TOPIK |
| Français (Tiếng Pháp) | Phiên âm IPA | CEFR |
| Deutsch (Tiếng Đức) | Phiên âm IPA | CEFR |
| Español (Tiếng Tây Ban Nha) | Phiên âm IPA | CEFR |
| Italiano (Tiếng Ý) | Phiên âm IPA | CEFR |
| Português (Tiếng Bồ Đào Nha) | Phiên âm IPA | CEFR |
| Русский (Tiếng Nga) | Chữ Latinh có dấu trọng âm | CEFR |
| ไทย (Tiếng Thái) | Chữ Latinh có dấu thanh và độ dài nguyên âm | Sơ cấp, trung cấp, cao cấp |
| Bahasa Indonesia (Tiếng Indonesia) | Phiên âm IPA | CEFR |

Với tiếng Trung, tiếng Nhật và từ gốc Hán trong tiếng Hàn, mẹo nhớ dùng âm Hán Việt, ví dụ 学生 → HỌC SINH.
Thẻ tiếng Anh có thêm mục lỗi hay gặp khi thi IELTS.

Tiếng Anh và tiếng Trung được làm kỹ nhất. Mười ngôn ngữ còn lại mới được thêm ở bản 2.8.0.

## Câu hỏi thường gặp

**Voca có mất phí không?**<br>
Voca miễn phí. Khoản duy nhất bạn có thể phải trả là phí dùng AI, trả trực tiếp cho nhà cung cấp AI của bạn.

**Không kết nối AI thì dùng được gì?**<br>
Bạn vẫn đăng nhập, xem và ôn các thẻ đã có. Bản cài mới có sẵn một ít thẻ tiếng Anh mẫu trong tài khoản quản trị để bạn thử.
Tạo thẻ mới và dùng trợ lý luyện tập thì cần kết nối AI.

**Dữ liệu của tôi nằm ở đâu?**<br>
Trên chính máy bạn cài Voca. Nội dung chỉ được gửi ra ngoài tới dịch vụ AI và dịch vụ giọng đọc mà bạn tự kết nối.
Ngoài ra, giao diện có tải phông chữ từ Google Fonts.

**Người nhà tôi dùng chung được không?**<br>
Được. Mỗi người bấm **Đăng ký** ở màn hình đăng nhập để có tài khoản và kho từ riêng.

**Tôi dùng trên điện thoại được không?**<br>
Được, nếu điện thoại cùng mạng Wi-Fi với máy đang chạy Voca. Trên điện thoại, mở trình duyệt và vào
`http://<địa chỉ IP của máy tính>:22052`. Bạn có thể chọn "Thêm vào màn hình chính" để mở nhanh như một ứng dụng.

**Lệnh cài đặt báo thiếu Java hoặc không thấy Docker?**<br>
Cài Java 21 và Docker Desktop theo [README](../README.md#cài-đặt), mở Docker Desktop, rồi chạy lại lệnh.

**Tôi gặp lỗi khác thì hỏi ở đâu?**<br>
Mở một câu hỏi tại [trang Issues](https://github.com/thaonv7995/voca-dictionary-2.0/issues). Nếu được, gửi kèm vài dòng cuối của file `voca/voca.log`.

## Ứng dụng đi kèm

- **Tiện ích Chrome:** lưu từ khi đang đọc web, tô màu những từ bạn đã lưu và hiện nghĩa tiếng Việt ngay trên trang.
  Tải `voca-chrome.zip` ở [trang Releases](https://github.com/thaonv7995/voca-dictionary-2.0/releases/latest) rồi làm theo [hướng dẫn cài tiện ích](../chrome-extension/README.md).
- **Ứng dụng iOS:** bản dành cho iPhone, hiện phải tự build bằng Xcode. Xem [hướng dẫn iOS](../ios/README.md).

## Những điều chưa làm được

- Tiện ích Chrome và ứng dụng iOS mới hỗ trợ tiếng Anh và tiếng Trung. Mười ngôn ngữ còn lại chỉ có trên bản web.
- Giao diện web còn lẫn tiếng Anh và tiếng Việt.
- Chưa có bản cài đặt một cú nhấp chuột. Bạn vẫn cần cài Java và Docker trước.
