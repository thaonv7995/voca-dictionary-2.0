<p align="center">
  <img src="docs/images/banner.png" alt="Voca — Sổ tay từ vựng có AI, cho người Việt" width="100%" />
</p>

# Voca

[![Release](https://img.shields.io/github/v/release/thaonv7995/voca-dictionary-2.0?sort=semver&label=phi%C3%AAn%20b%E1%BA%A3n)](https://github.com/thaonv7995/voca-dictionary-2.0/releases) [![Build](https://github.com/thaonv7995/voca-dictionary-2.0/actions/workflows/release.yml/badge.svg)](https://github.com/thaonv7995/voca-dictionary-2.0/actions/workflows/release.yml)

Sổ tay từ vựng chạy trên trình duyệt, tự cài trên máy của bạn. Gõ một từ mới, AI soạn thẻ từ bằng tiếng Việt
(nghĩa, cách đọc, ví dụ, mẹo nhớ), rồi bạn ôn lại bằng flashcard và bài luyện. Hỗ trợ 12 ngôn ngữ.

## Cài đặt

**Cần có trước:** [Java 21 trở lên](https://adoptium.net/) và [Docker Desktop](https://www.docker.com/products/docker-desktop/) đang mở.

**1. Chạy lệnh cài đặt**

macOS hoặc Linux, trong Terminal:

```bash
REPO=thaonv7995/voca-dictionary-2.0
curl -fsSL "https://github.com/$REPO/releases/latest/download/install.sh" | sh -s -- "$REPO"
```

Windows, trong PowerShell:

```powershell
$env:VOCA_REPO="thaonv7995/voca-dictionary-2.0"
iwr "https://github.com/$env:VOCA_REPO/releases/latest/download/install.ps1" -UseBasicParsing | iex
```

**2. Mở Voca** tại **http://localhost:22052** và đăng nhập bằng `admin@voca.local` / `change-me`.

**3. Đổi mật khẩu** trong biểu tượng bánh răng → **Hồ sơ**.

**4. Kết nối AI** trong biểu tượng bánh răng → **Kết nối AI**: điền Base URL, Model và API Key của dịch vụ AI bạn dùng
(chuẩn OpenAI), rồi bấm **Lưu & kiểm tra kết nối**. Chưa có bước này thì Voca chưa tạo được thẻ mới.

Muốn cập nhật lên bản mới, chạy lại lệnh ở bước 1. Chi tiết hơn có trong [hướng dẫn sử dụng](docs/guide.md).

## Voca làm được gì

<p align="center">
  <img src="docs/images/how-it-works.png" alt="Ba bước: gõ từ, AI soạn thẻ, ôn lại và luyện tập" width="100%" />
</p>

- **Tạo thẻ từ bằng AI:** nghĩa tiếng Việt, cách đọc, ví dụ, cụm hay đi kèm, mẹo nhớ, lỗi người Việt hay mắc.
- **Ôn và luyện:** flashcard, trắc nghiệm, bài đọc và hội thoại viết từ chính những từ bạn đang học.
- **Nghe phát âm** và **tập viết chữ Hán** theo thứ tự nét.
- **Nhiều người dùng chung:** mỗi người một tài khoản và một kho từ riêng.
- **Lưu từ khi đang đọc web** bằng [tiện ích Chrome](chrome-extension/README.md) đi kèm.

**12 ngôn ngữ:** English, 中文, 日本語, 한국어, Français, Deutsch, Español, Italiano, Português, Русский, ไทย, Bahasa Indonesia.

## Hình ảnh

![Kho từ tiếng Anh với chi tiết thẻ resilient](docs/images/web-card-english.png)

<p align="center">
  <img src="docs/images/web-language-picker.png" width="49%" alt="Bảng chọn ngôn ngữ muốn học" />
  <img src="docs/images/web-flashcard.png" width="49%" alt="Flashcard tiếng Nhật" />
</p>

<p align="center">
  <img src="docs/images/web-card-japanese.png" width="49%" alt="Thẻ tiếng Nhật có kana, romaji và mẹo nhớ bằng âm Hán Việt" />
  <img src="docs/images/web-card-chinese.png" width="49%" alt="Thẻ tiếng Trung có pinyin và ô tập viết" />
</p>

<sub>Ảnh chụp từ bản 2.8.0 với dữ liệu mẫu.</sub>

## Tìm hiểu thêm

- [Hướng dẫn sử dụng](docs/guide.md): kết nối AI, sao lưu, 12 ngôn ngữ, câu hỏi thường gặp
- [Tiện ích Chrome](chrome-extension/README.md) và [ứng dụng iOS](ios/README.md)
- [Tài liệu cho lập trình viên](docs/development.md) và [API](docs/api.md)
- [Hướng dẫn đóng góp](CONTRIBUTING.md), hoặc báo lỗi tại [trang Issues](https://github.com/thaonv7995/voca-dictionary-2.0/issues)

## Giấy phép

Mã nguồn công khai để tham khảo và tự cài đặt. Dự án chưa gắn giấy phép mã nguồn mở chính thức;
nếu muốn dùng lại mã nguồn, hãy mở một câu hỏi tại trang Issues trước.
