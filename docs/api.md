# API của Voca

Voca cho phép ứng dụng khác lưu từ, lấy thẻ và sinh âm thanh thông qua API key.
Mỗi người dùng tự tạo key trong **Cài đặt → API Keys**.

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
