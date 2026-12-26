# Voca Dictionary

Ứng dụng lưu trữ và học **từ vựng** với spaced repetition (FSRS), phát âm và trợ lý AI — đóng gói thành
**một binary chạy trên một cổng**, hỗ trợ đa người dùng và cung cấp **API cho hệ thống bên thứ ba**.

[![Release](https://img.shields.io/github/v/release/thaonv7995/voca-dictionary-2.0?sort=semver)](https://github.com/thaonv7995/voca-dictionary-2.0/releases)
[![Build](https://github.com/thaonv7995/voca-dictionary-2.0/actions/workflows/release.yml/badge.svg)](https://github.com/thaonv7995/voca-dictionary-2.0/actions/workflows/release.yml)
![Java 21](https://img.shields.io/badge/Java-21-orange)
![Spring Boot 3.4](https://img.shields.io/badge/Spring%20Boot-3.4-6DB33F)
![React 19](https://img.shields.io/badge/React-19-61DAFB)

## Ảnh chụp màn hình

![Lưới từ vựng & Global Agent](docs/web-dictionary.png)
*Lưới từ vựng (lọc/tìm kiếm, chi tiết thẻ) cạnh Global Agent — sinh bài đọc hiểu kèm câu hỏi trắc nghiệm A/B/C/D.*

![Global Agent — Drills & Assistant](docs/web-agent.png)
*Trợ lý AI toàn cục: trắc nghiệm (drills), luyện đọc/nghe hội thoại và hỏi đáp.*

<p align="center">
  <img src="docs/mobile-grid.png" width="31%" alt="Mobile — grid & search" />&nbsp;&nbsp;
  <img src="docs/mobile-preview.png" width="31%" alt="Mobile — card preview" />&nbsp;&nbsp;
  <img src="docs/mobile-assistant.png" width="31%" alt="Mobile — assistant & practice" />
</p>
<p align="center"><sub>Ứng dụng iOS native được phát triển cùng web app và backend hiện tại.</sub></p>

## Tính năng

- **Đa người dùng** — JWT (access + refresh xoay vòng), bcrypt, vai trò `ADMIN`.
- **Kho từ riêng theo user** — mỗi tài khoản có danh sách độc lập (tìm kiếm/lọc, flashcard, cấp độ, tạo thẻ bằng AI, phát âm). Nội dung một từ chỉ sinh bằng LLM **một lần**, user khác thêm cùng từ sẽ được **copy** (tiết kiệm token).
- **12 ngôn ngữ học** — English, 中文, 日本語, 한국어, Français, Deutsch, Español, Italiano, Português, Русский, ไทย, Bahasa Indonesia. Nghĩa và giải thích luôn bằng tiếng Việt; mỗi ngôn ngữ có kho từ, cách đọc (IPA, pinyin, kana, romaja, phiên âm Latin có dấu thanh…), giọng đọc và bộ quy tắc sinh thẻ riêng (JLPT/TOPIK/HSK/CEFR, giống của danh từ, thể của động từ, lượng từ, âm Hán Việt, lỗi người Việt hay mắc…).
- **Chọn ngôn ngữ khi bắt đầu** — tài khoản chưa cài đặt sẽ được hỏi muốn học ngôn ngữ nào (chọn một hoặc nhiều); đổi lại bất cứ lúc nào ở nút cạnh bộ chuyển ngôn ngữ hoặc trong Settings → Học tập. Bỏ chọn một ngôn ngữ chỉ ẩn kho từ đó, không xóa thẻ.
- **English và Hán ngữ chuyên sâu** — hai ngôn ngữ này giữ giao diện và prompt riêng (IELTS cho English; pinyin, Hán Việt, ô tập viết Hán tự và phiếu A4 cho Hán ngữ). Các ngôn ngữ còn lại dùng chung một bộ prompt theo hồ sơ ngôn ngữ.
- **Mobile Hán ngữ** — kế hoạch triển khai parity với web nằm tại [`docs/ios-hanzi-plan.md`](docs/ios-hanzi-plan.md).
- **Spaced repetition (FSRS-5)** — tính phía server: độ ổn định/độ khó, thẻ đến hạn, thống kê.
- **Trợ lý AI (streaming)** — hỏi đáp, quiz, sinh bài luyện tập (drills/reading) qua SSE.
- **API key tự phục vụ** — mỗi user tự tạo/thu hồi/xóa key cho hệ thống khác gọi vào `/v1`, kèm tài liệu API tải về được.
- **Quản trị người dùng** — admin liệt kê / đổi quyền / xóa (có ràng buộc an toàn).
- **Bảo mật** — khóa LLM/TTS lưu server-side theo từng user, không lộ ra trình duyệt.
- **PWA** — cài như ứng dụng, hoạt động offline cơ bản, tự cập nhật.
- **Chrome extension** — lưu từ hoặc cụm từ English/中文, phân tích bài đang đọc bằng AI, tô màu theo kho từ và hiện nghĩa Việt theo ngữ cảnh. [Hướng dẫn cài đặt](chrome-extension/README.md).

## Cài đặt nhanh

Chỉ cần **Java 21+**. PostgreSQL sẽ được tự dựng bằng Docker (nếu có), hoặc dùng Postgres sẵn có
(`db=voca user=voca pass=voca` trên `:5432`). App chạy tại **http://localhost:22052**.

**macOS / Linux**
```bash
REPO=thaonv7995/voca-dictionary-2.0
curl -fsSL "https://github.com/$REPO/releases/latest/download/install.sh" | sh -s -- "$REPO"
```

Chạy lại cùng lệnh để update. Installer sẽ dừng tiến trình `voca.jar` cũ, thay file, khởi động bản mới
ở chế độ nền và trả terminal sau khi health check thành công. Log nằm tại `voca/voca.log`.

**Windows (PowerShell)**
```powershell
$env:VOCA_REPO="thaonv7995/voca-dictionary-2.0"
iwr "https://github.com/$env:VOCA_REPO/releases/latest/download/install.ps1" -UseBasicParsing | iex
```

**Thủ công** (mọi OS có Java 21)
```bash
docker run -d --name voca-db -e POSTGRES_USER=voca -e POSTGRES_PASSWORD=voca -e POSTGRES_DB=voca -p 5432:5432 postgres:16
curl -fL "https://github.com/thaonv7995/voca-dictionary-2.0/releases/latest/download/voca.jar" -o voca.jar
java -jar voca.jar
```

Đăng nhập admin lần đầu: `admin@voca.local` / `change-me`.

## Phát triển

**Yêu cầu:** Java 21 · Node 20+ · PostgreSQL 16 (hoặc `docker compose` trong `backend/`).

```bash
# Database
cd backend && docker compose up -d        # Postgres :5432

# Backend (:22052)
./gradlew bootRun

# Web (:5173 — proxy /api & /v1 sang :22052)
cd ../web && npm install && npm run dev
```

**Build production (một binary):**
```bash
cd web && npm run build                    # → web/dist
cd ../backend && ./gradlew bootJar         # nhúng web/dist vào jar
java -jar build/libs/voca-backend-2.8.0.jar
```

GitHub Actions đóng gói JAR, installer và `voca-chrome.zip` khi push tag `v*.*.*` (`.github/workflows/release.yml`).

## Kiến trúc

```
voca-dictionary/
├── backend/   Spring Boot 3.4 (Java 21) — API + nhúng SPA, một binary/một port
├── web/       React 19 + Vite 6 + TypeScript (PWA) — UI kế thừa từ v1
├── chrome-extension/  Chrome Manifest V3 — thêm từ và đọc trên trang
└── ios/       SwiftUI native
```

Một cổng, ba vùng định tuyến & bảo mật:

| Vùng | Dành cho | Xác thực |
|------|----------|----------|
| `/v1/**` | Hệ thống bên thứ ba | API key (`X-API-Key` / `Bearer`), có scope & rate-limit |
| `/api/**` | Web/iOS người dùng cuối | JWT (`/api/admin/**` yêu cầu `ROLE_ADMIN`) |
| `/**` | SPA, Swagger, actuator | công khai |

## Cấu hình

Tất cả qua biến môi trường (đều có mặc định để chạy ngay):

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `PORT` | `22052` | Cổng HTTP |
| `DB_URL` | `jdbc:postgresql://localhost:5432/voca` | Chuỗi kết nối Postgres |
| `DB_USERNAME` / `DB_PASSWORD` | `voca` / `voca` | Thông tin đăng nhập DB |
| `VOCA_ADMIN_EMAIL` / `VOCA_ADMIN_PASSWORD` | `admin@voca.local` / `change-me` | Admin seed lần đầu |
| `VOCA_JWT_ACCESS_TTL` | `1800` | TTL access token (giây, mặc định 30 phút; client tự làm mới) |
| `VOCA_LLM_BASE_URL` · `VOCA_LLM_API_KEY` · `VOCA_LLM_MODEL` | — | LLM mặc định (hoặc cấu hình theo user trong Settings) |
| `VOCA_LLM_PAGE_BATCH_TIMEOUT` | `120s` | Thời gian chờ AI cho mỗi lô khi phân tích toàn trang. Đặt lớn hơn 0 và dưới 15 phút. Giới hạn toàn trang là 15 phút, tạo thẻ là 60 giây. |
| `VOCA_LLM_PAGE_CONCURRENCY` | `2` | Số lô AI chạy song song cho mỗi lần phân tích trang, từ `1` đến `3`. Chọn `1` nếu nhà cung cấp giới hạn số yêu cầu đồng thời. |
| `VOCA_TTS_BASE_URL` · `VOCA_TTS_API_KEY` | — | TTS mặc định |
| `VOCA_JWT_SECRET` | khóa dev có sẵn | Khóa ký token đăng nhập. **Phải đặt giá trị riêng khi chạy thật** (tối thiểu 32 byte). |
| `VOCA_SECRETS_KEY` | — | Khóa mã hóa API key LLM/TTS mà người dùng lưu trên server. Bỏ trống → suy ra từ `VOCA_JWT_SECRET`. |
| `VOCA_LLM_CARD_MODEL` | — | Model nhanh hơn chỉ dùng để sinh thẻ từ vựng (áp dụng khi người dùng không tự chọn nhà cung cấp/model). |
| `VOCA_AUDIO_DIR` | `./data/audio` | Thư mục lưu audio đã tổng hợp |
| `VOCA_AUDIO_MAX_CACHE_MB` | `2048` | Dung lượng tối đa của kho audio; vượt ngưỡng thì xóa bản ít dùng nhất. `0` = không giới hạn. |
| `VOCA_SLOW_REQUEST_MS` | `1000` | Ghi log các request `/api`, `/v1` chậm hơn ngưỡng này (kèm thời gian gọi LLM/TTS). `0` = tắt. |

**Lưu ý khi nâng cấp từ 2.7.0 lên 2.8.0 (đa ngôn ngữ):**

- Migration `V6` thêm cột `user_settings.learning_languages`. Tài khoản cũ có giá trị `null`, nên lần mở web
  kế tiếp sẽ thấy bảng chọn ngôn ngữ với các ngôn ngữ đang có thẻ được đánh dấu sẵn. Thẻ và cài đặt cũ giữ nguyên.
- Slug thẻ: English giữ nguyên (`resilient`), Hán ngữ giữ tiền tố `zh-` (`zh-你好`), ngôn ngữ khác dùng
  `<mã>_<từ>` (`ja_ありがとう`, `fr_bonjour`) — cùng một chữ ở hai ngôn ngữ không đè lên nhau.
- Ứng dụng iOS/macOS và Chrome extension chưa có bảng chọn ngôn ngữ; hai nơi này vẫn chỉ làm việc với English và Hán ngữ.

**Lưu ý khi nâng cấp từ 2.6.3 trở về trước lên 2.7.0:**

- Sao lưu database trước khi nâng cấp. Migration thêm cột vào bảng `cards` và API key LLM/TTS của người dùng
  được mã hóa lại khi khởi động; bản 2.6.3 trở về trước không đọc được các key đã mã hóa, nên muốn hạ cấp
  phải khôi phục bản sao lưu.
- Đổi `VOCA_SECRETS_KEY` (hoặc `VOCA_JWT_SECRET` khi không đặt `VOCA_SECRETS_KEY`) sang một giá trị khác hẳn
  làm các key đã lưu không giải mã được — người dùng nhập lại key trong Settings. Riêng việc chuyển từ khóa
  dev mặc định sang khóa thật, hoặc bổ sung `VOCA_SECRETS_KEY` lần đầu, được tự xử lý khi khởi động.
- Audio cũ trong `VOCA_AUDIO_DIR` vẫn dùng được; audio mới nằm trong `store/` (dùng chung theo nội dung + giọng)
  và `refs/` (theo từng người dùng).

## API

Tài liệu tích hợp đầy đủ (ví dụ curl, mẫu response) tải trong ứng dụng: **Settings → API Keys →
Tải tài liệu API (.md)** — hoặc `GET /api/docs/v1`. OpenAPI: `/swagger-ui.html`, `/v3/api-docs`.

**Public — `/v1/**`** (API key)

| Method | Path | Scope |
|--------|------|-------|
| GET | `/v1/health` | — |
| GET | `/v1/languages` (danh sách ngôn ngữ hỗ trợ) | API key hợp lệ bất kỳ |
| GET | `/v1/cards` (`?ifChangedSince=`) | `cards:read` |
| GET | `/v1/cards/lookup?word=` | `cards:read` |
| GET | `/v1/cards/{slug}` | `cards:read` |
| POST | `/v1/cards/create` (`"language"`: mã ngôn ngữ, mặc định `en`, mã lạ → 400 `UNSUPPORTED_LANGUAGE`; `"async": true` → trả 202 ngay, sinh nội dung ở nền) | `cards:create` |
| GET | `/v1/audio/{id}` (`?generate=true` → sinh và trả MP3 trong một lần gọi) | `audio:read` |
| POST | `/v1/audio/{id}` | `audio:read` |
| POST | `/v1/practice/{drills,reading}` (SSE) | `practice:generate` |

<details>
<summary><strong>App — <code>/api/**</code></strong> (JWT)</summary>

| Nhóm | Endpoint |
|------|----------|
| Auth | `POST /api/auth/{register,login,refresh,logout}` · `GET /api/auth/me` |
| Cards | `GET /api/cards` (`?ifChangedSince=`) · `POST /api/cards` · `GET/DELETE /api/cards/{slug}` · `PATCH /api/cards/{slug}/level` · `POST /api/cards/create` · `POST /api/cards/fill-meanings` |
| Học tập | `POST /api/review` · `GET /api/study/due` · `GET /api/study/stats` |
| AI | `POST /api/chat/completions` (SSE) · `POST /api/tts` · `GET/POST /api/audio/{id}` |
| Settings | `GET/PUT /api/user/settings` (gồm `learningLanguages` và giọng theo ngôn ngữ `voices.languageVoices`) · `GET /api/languages` |
| API key | `GET/POST /api/user/api-keys` · `POST /api/user/api-keys/{id}/revoke` · `DELETE /api/user/api-keys/{id}` |
| Tài liệu | `GET /api/docs/v1` |
| Admin | `POST/GET /api/admin/users` · `PATCH/DELETE /api/admin/users/{id}` · `/api/admin/api-clients` · `/api/admin/api-keys` |

</details>

## Roadmap

- Client iOS (SwiftUI) sinh từ OpenAPI.
- Mã hoá at-rest cho khóa LLM/TTS trong `user_settings`.
- Rate-limit phân tán (Bucket4j + Redis) cho triển khai nhiều instance.
- Bộ test tự động (FSRS, integration).

## License

Dự án cá nhân.
