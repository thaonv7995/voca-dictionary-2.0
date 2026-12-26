# Hướng dẫn đóng góp

Cảm ơn bạn đã quan tâm tới Voca. Có nhiều cách để giúp, và không phải cách nào cũng cần viết code.

## Không cần viết code

- **Báo lỗi.** Mở một issue tại [trang Issues](https://github.com/thaonv7995/voca-dictionary-2.0/issues). Hãy ghi rõ bạn đã làm gì,
  bạn mong thấy gì, thực tế thấy gì, kèm ảnh chụp màn hình nếu có.
- **Góp ý nội dung thẻ.** Nếu bạn rành một trong 12 ngôn ngữ và thấy thẻ do AI soạn sai hoặc thiếu
  (cách đọc, ví dụ gượng, mẹo nhớ không hợp), hãy gửi ví dụ cụ thể. Đây là cách cải thiện chất lượng nhanh nhất.
- **Đề xuất tính năng.** Mô tả bạn đang muốn làm gì khi học, thay vì chỉ mô tả cái nút bạn muốn có.

## Sửa code

1. Fork repo và tạo nhánh mới từ `main`.
2. Dựng môi trường theo [docs/development.md](docs/development.md).
3. Sửa, rồi chạy đủ ba bước kiểm tra dưới đây. Build web trước vì backend nhúng `web/dist` vào file jar.

```bash
cd web && npm ci && npm run build
cd ../chrome-extension && npm ci && npm test && npm run build
cd ../backend && ./gradlew test bootJar --no-daemon
```

4. Mở pull request, mô tả ngắn gọn thay đổi và cách bạn đã kiểm tra.

## Vài quy ước

- Thông điệp commit theo dạng `feat: ...`, `fix: ...`, `docs: ...`.
- Danh sách ngôn ngữ nằm ở hai file và phải khớp nhau: `backend/src/main/java/site/thaonv/voca/card/Languages.java`
  và `web/src/core/data/languages.ts`.
- Phần giải thích trên thẻ luôn bằng tiếng Việt. Khi sửa prompt, giữ nguyên nguyên tắc này.
- Không đưa API key, mật khẩu hay dữ liệu cá nhân vào commit, issue hoặc ảnh chụp màn hình.

## Giấy phép

Dự án hiện chưa gắn giấy phép mã nguồn mở chính thức. Xem mục Giấy phép trong [README](README.md).
