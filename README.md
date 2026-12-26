<p align="center">
  <img src="docs/images/banner.png" alt="Voca — Sổ tay từ vựng có AI, cho người Việt" width="100%" />
</p>

# Voca

[![Release](https://img.shields.io/github/v/release/thaonv7995/voca-dictionary-2.0?sort=semver&label=phi%C3%AAn%20b%E1%BA%A3n)](https://github.com/thaonv7995/voca-dictionary-2.0/releases) [![Build](https://github.com/thaonv7995/voca-dictionary-2.0/actions/workflows/release.yml/badge.svg)](https://github.com/thaonv7995/voca-dictionary-2.0/actions/workflows/release.yml)

Voca là một cuốn sổ tay từ vựng chạy trên trình duyệt. Bạn gõ một từ mới, AI soạn sẵn thẻ từ bằng tiếng Việt
(nghĩa, cách đọc, ví dụ, mẹo nhớ), rồi bạn ôn lại bằng flashcard và bài luyện.

Voca là phần mềm bạn tự cài trên máy của mình. Từ vựng của bạn nằm trên máy bạn, không nằm trên máy chủ của ai khác.

**Mục lục:** [Voca làm được gì](#voca-làm-được-gì) · [Cách dùng](#cách-dùng-trong-3-bước) · [Hình ảnh](#hình-ảnh) ·
[12 ngôn ngữ](#12-ngôn-ngữ) · [Cài đặt](#cài-đặt) · [Kết nối AI](#kết-nối-ai) · [Câu hỏi thường gặp](#câu-hỏi-thường-gặp) ·
[Dành cho lập trình viên](#dành-cho-lập-trình-viên)

## Voca làm được gì

- **Tạo thẻ từ bằng AI.** Gõ một từ hoặc cụm từ, Voca viết nghĩa tiếng Việt, cách đọc, ví dụ, các cụm hay đi kèm,
  mẹo nhớ và lỗi người Việt hay mắc với từ đó.
- **Học 12 ngôn ngữ.** Mỗi ngôn ngữ có kho từ riêng, giọng đọc riêng và cách soạn thẻ riêng. Phần giải thích luôn bằng tiếng Việt.
- **Ôn bằng flashcard.** Lật thẻ để tự kiểm tra, đánh dấu mức độ thuộc: New, Learning, Known, Mastered.
- **Luyện tập với trợ lý AI.** Trắc nghiệm, bài đọc, bài báo ngắn và hội thoại được viết từ chính những từ bạn đang học.
  Bạn cũng có thể hỏi trợ lý về một từ bất kỳ.
- **Nghe phát âm.** Bấm biểu tượng loa cạnh từ để nghe đọc.
- **Tập viết chữ Hán.** Thẻ tiếng Trung có ô tập viết theo thứ tự nét và phiếu A4 để in ra luyện.
- **Nhiều người dùng chung.** Mỗi người một tài khoản và một kho từ riêng. Phù hợp cho gia đình hoặc nhóm học.
- **Lưu từ ngay khi đang đọc web.** Tiện ích Chrome đi kèm cho phép bôi đen một từ trên trang để lưu vào Voca.

## Cách dùng trong 3 bước

<p align="center">
  <img src="docs/images/how-it-works.png" alt="Ba bước: gõ từ, AI soạn thẻ, ôn lại và luyện tập" width="100%" />
</p>

1. **Gõ từ bạn vừa gặp** vào ô tìm kiếm. Nếu từ chưa có trong kho, bấm nút **Create**.
2. **Chờ vài giây** để AI soạn thẻ. Thẻ mới xuất hiện trong kho từ của ngôn ngữ đang chọn.
3. **Ôn lại** bằng flashcard, hoặc mở trợ lý AI ở góc dưới bên phải để làm bài luyện.

## Hình ảnh

**Kho từ và chi tiết một thẻ**

![Kho từ tiếng Anh với chi tiết thẻ resilient](docs/images/web-card-english.png)

**Chọn ngôn ngữ muốn học và ôn bằng flashcard**

<p align="center">
  <img src="docs/images/web-language-picker.png" width="49%" alt="Bảng chọn ngôn ngữ muốn học" />
  <img src="docs/images/web-flashcard.png" width="49%" alt="Flashcard tiếng Nhật" />
</p>

**Thẻ tiếng Nhật và tiếng Trung**

<p align="center">
  <img src="docs/images/web-card-japanese.png" width="49%" alt="Thẻ tiếng Nhật có kana, romaji và mẹo nhớ bằng âm Hán Việt" />
  <img src="docs/images/web-card-chinese.png" width="49%" alt="Thẻ tiếng Trung có pinyin và ô tập viết" />
</p>

**Bài luyện do trợ lý AI soạn từ kho từ của bạn**

![Bài trắc nghiệm do trợ lý AI tạo](docs/images/web-ai-drill.png)

<sub>Ảnh chụp từ bản 2.8.0 với dữ liệu mẫu.</sub>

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

## Cài đặt

Voca chạy trên máy tính của bạn (Windows, macOS hoặc Linux) và mở bằng trình duyệt. Cài một lần mất khoảng 10 phút.

### Cần chuẩn bị

| Phần mềm | Để làm gì | Tải ở đâu |
|----------|-----------|-----------|
| **Java 21** trở lên | Để chạy Voca | [adoptium.net](https://adoptium.net/) |
| **Docker Desktop** | Để Voca tự dựng nơi lưu dữ liệu | [docker.com](https://www.docker.com/products/docker-desktop/) |

Cài xong Docker Desktop thì mở nó lên và để nó chạy. Mỗi lần khởi động lại máy, bạn cần mở Docker Desktop trước rồi chạy lại lệnh ở Bước 1.

### Bước 1: Chạy lệnh cài đặt

**macOS hoặc Linux:** mở ứng dụng Terminal, dán lệnh sau rồi nhấn Enter.

```bash
REPO=thaonv7995/voca-dictionary-2.0
curl -fsSL "https://github.com/$REPO/releases/latest/download/install.sh" | sh -s -- "$REPO"
```

**Windows:** mở PowerShell, dán lệnh sau rồi nhấn Enter.

```powershell
$env:VOCA_REPO="thaonv7995/voca-dictionary-2.0"
iwr "https://github.com/$env:VOCA_REPO/releases/latest/download/install.ps1" -UseBasicParsing | iex
```

Lệnh này tải Voca về thư mục `voca`, dựng nơi lưu dữ liệu và khởi động Voca ở chế độ chạy ngầm.

### Bước 2: Mở Voca

Mở trình duyệt và vào địa chỉ **http://localhost:22052**.

Đăng nhập bằng tài khoản quản trị có sẵn:

- Email: `admin@voca.local`
- Mật khẩu: `change-me`

### Bước 3: Đổi mật khẩu

Bấm biểu tượng bánh răng, vào **Hồ sơ → Đổi mật khẩu**. Đừng bỏ qua bước này nếu người khác cũng truy cập được máy của bạn.

### Bước 4: Kết nối AI

Xem mục [Kết nối AI](#kết-nối-ai) ngay bên dưới. Chưa có bước này thì Voca chưa tạo được thẻ mới.

### Cập nhật, dừng và sao lưu

- **Cập nhật lên bản mới:** chạy lại đúng lệnh ở Bước 1. Dữ liệu được giữ nguyên.
- **Dừng Voca trên macOS hoặc Linux:** `kill $(cat voca/.voca.pid)`
- **Dừng Voca trên Windows:** `Stop-Process -Id (Get-Content voca\.voca.pid)`
- **Sao lưu dữ liệu:** chạy lần lượt hai lệnh dưới đây. File `voca-backup.sql` sẽ xuất hiện trong thư mục hiện tại.

```bash
docker exec voca-db pg_dump -U voca -f /tmp/voca-backup.sql voca
docker cp voca-db:/tmp/voca-backup.sql .
```

Dữ liệu của bạn nằm trong Docker, ở mục có tên `voca-db`. Xóa mục này là mất toàn bộ từ vựng, nên hãy sao lưu trước.

## Kết nối AI

Voca không có sẵn AI bên trong. Bạn dùng tài khoản AI của riêng bạn, và Voca gửi yêu cầu tới đó mỗi khi cần soạn thẻ hay bài luyện.

<p align="center">
  <img src="docs/images/web-settings-ai.png" alt="Màn hình Cài đặt, mục Kết nối AI" width="80%" />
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
Cài hai phần mềm ở mục [Cần chuẩn bị](#cần-chuẩn-bị), mở Docker Desktop, rồi chạy lại lệnh.

**Tôi gặp lỗi khác thì hỏi ở đâu?**<br>
Mở một câu hỏi tại [trang Issues](https://github.com/thaonv7995/voca-dictionary-2.0/issues). Nếu được, gửi kèm vài dòng cuối của file `voca/voca.log`.

## Ứng dụng đi kèm

- **Tiện ích Chrome:** lưu từ khi đang đọc web, tô màu những từ bạn đã lưu và hiện nghĩa tiếng Việt ngay trên trang.
  Tải `voca-chrome.zip` ở [trang Releases](https://github.com/thaonv7995/voca-dictionary-2.0/releases/latest) rồi làm theo [hướng dẫn cài tiện ích](chrome-extension/README.md).
- **Ứng dụng iOS:** bản dành cho iPhone, hiện phải tự build bằng Xcode. Xem [hướng dẫn iOS](ios/README.md).

## Những điều chưa làm được

- Tiện ích Chrome và ứng dụng iOS mới hỗ trợ tiếng Anh và tiếng Trung. Mười ngôn ngữ còn lại chỉ có trên bản web.
- Giao diện web còn lẫn tiếng Anh và tiếng Việt.
- Chưa có bản cài đặt một cú nhấp chuột. Bạn vẫn cần cài Java và Docker trước.

## Dành cho lập trình viên

- [Chạy từ mã nguồn, kiến trúc, cấu hình và ghi chú nâng cấp](docs/development.md)
- [API cho ứng dụng khác](docs/api.md): lưu từ, lấy thẻ và sinh âm thanh bằng API key
- [Hướng dẫn đóng góp](CONTRIBUTING.md)

Voca gồm một máy chủ Spring Boot (Java 21), giao diện web React và cơ sở dữ liệu PostgreSQL, đóng gói thành một file chạy trên một cổng.

## Đóng góp

Mọi đóng góp đều được hoan nghênh, kể cả khi bạn không viết code:

- Báo lỗi hoặc đề xuất tính năng tại [trang Issues](https://github.com/thaonv7995/voca-dictionary-2.0/issues).
- Góp ý về nội dung thẻ của ngôn ngữ bạn rành: thẻ sai ở đâu, thiếu gì.
- Gửi pull request. Xem [hướng dẫn đóng góp](CONTRIBUTING.md) trước khi bắt đầu.

## Giấy phép

Mã nguồn được công khai để mọi người tham khảo và tự cài đặt cho mình. Dự án hiện chưa gắn giấy phép mã nguồn mở chính thức.
Nếu bạn muốn dùng lại mã nguồn cho một sản phẩm khác, hãy mở một câu hỏi tại trang Issues trước.
