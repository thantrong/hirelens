# HireLens — AI CV Screening & Candidate Tracker

Hệ thống tuyển dụng: nhận CV, lọc ứng viên theo thang điểm, ra quyết định tuyển
dụng có lưu lịch sử. Phase 1 = Business MVP (chưa có AI); AI screening sẽ được
bật ở Phase 4.

## Kiến trúc

- **Stack**: Next.js 16 (App Router, TS strict), Prisma 7 + PostgreSQL 16, Auth.js v5 (JWT), Zod.
- **Phân lớp**: Presentation (`src/app/api`) → Services (`src/services`) → Domain pure (`src/domain`) → Infrastructure (`src/infrastructure`).
- **RBAC single-tenant**: RECRUITER chỉ thấy dữ liệu của mình (`createdById`); ADMIN thấy tất cả.
- **State machine** (`src/domain/transitions.ts`): system (`UPLOADED→PARSED→SCREENED`) chỉ gọi từ internal workflow; HR chỉ đặt `SHORTLISTED/INTERVIEW/REJECTED/HOLD`.
- Thiết kế đầy đủ: [`.docs/SYSTEM_DESIGN.md`](.docs/SYSTEM_DESIGN.md) (10 ADR).

## Yêu cầu

- Node.js 20+ (đã test trên v25)
- Docker (PostgreSQL 16)

## Cài đặt

```bash
# 1. Environment
cp .env.example .env
# sinh AUTH_SECRET: npx auth secret

# 2. Database (container hirelens-db, port 5433)
docker compose up -d

# 3. Dependencies + migrate + seed
npm install
npx prisma migrate dev
npx prisma db seed

# 4. Chay dev server
npm run dev
# -> http://localhost:3000
```

## Tài khoản demo

| Email | Mật khẩu | Vai trò |
|-------|----------|---------|
| `admin@hirelens.dev` | `password123` | ADMIN |
| `recruiter@hirelens.dev` | `password123` | RECRUITER |

## API chính

- `POST /api/auth/...` — đăng nhập (Auth.js credentials)
- `GET|POST /api/jobs` · `GET|PATCH /api/jobs/:id` · `PATCH /api/jobs/:id/status`
- `GET /api/applications` — danh sách (filter `jobId/status/recommendation/search`, phân trang)
- `POST /api/applications` — upload CV (multipart, bắt buộc có file hợp lệ)
- `GET /api/applications/:id` — chi tiết (candidate, resumeFile, decisions, notes)
- `POST /api/applications/:id/parse` — phân tích lại CV (retry, chỉ ở system status)
- `PATCH /api/applications/:id/candidate` — HR sửa/xác nhận thông tin ứng viên
- `POST /api/applications/:id/decisions` — quyết định HR (SHORTLIST/INTERVIEW/REJECT/HOLD)
- `POST /api/applications/:id/notes` — ghi chú
- `GET /api/applications/:id/resume` — download CV (private, authorization)

## Test

```bash
npx prisma generate
npm run test:unit        # không cần PostgreSQL
npm run test:integration # cần PostgreSQL local (docker compose up -d)
npm test                 # unit + integration
npm run lint
npm run typecheck
npm run build
```

Integration test tạo một database tạm duy nhất mỗi lần chạy và dọn khi kết thúc.
Mặc định kết nối PostgreSQL local ở port 5433. Nếu cần tuỳ chỉnh, đặt
`TEST_DATABASE_URL` với hostname loopback, database path `/hirelens_test` và
`schema=public` (user phải có quyền tạo DB). Test không dùng `DATABASE_URL`
của dev/prod và không drop database tồn tại sẵn.

Xem [quy trình backend và kiểm thử Harness](.docs/BACKEND_HARNESS.md).

## Lộ trình

1. ✅ **Phase 0–1**: Foundation + Business MVP (backend, auth, RBAC, state machine)
2. ✅ **Phase 2**: GUI & Dashboard
3. ✅ **Phase 3**: Resume parsing (PDF/DOCX) — đã qua re-review (confidence-based extraction, upload chỉ cần CV, candidate edit)
4. ⏳ **Phase 4**: AI screening (provider)
5. **Phase 5**: Polish + Deploy (Vercel + Neon/Railway)

## Thư mục

- `.docs/` — tài liệu thiết kế + review (xem để hiểu quyết định kiến trúc)
- `prisma/` — schema + migrations + seed
- `src/domain/` — enums (Zod), state machine, types AI (pure, không phụ thuộc DB)
- `src/services/` — use cases
- `src/infrastructure/` — storage (disk, PII-safe), durable queue
- `tests/` — unit + integration tests (Vitest)
