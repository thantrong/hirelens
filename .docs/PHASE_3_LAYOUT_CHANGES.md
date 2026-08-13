# Phase 3 Layout Review — Nội dung sửa đổi (cho Codex review)

Commit: `b79ddc0` — `feat: layout-aware resume parsing (Phase 3 layout review)`
Review nguồn: `.docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md` (Agent Response đã điền, gate all `[x]`).
Migration mới: `prisma/migrations/20260813013758_phase3_layout_structured/`.

## 1. Danh sách file thay đổi

### Mới (untracked trước commit)
- `src/domain/resume-layout.ts` — model layout + thuật toán ordering + `StructuredResume`.
- `tests/resume-layout.test.ts` — 9 test cho layout model.
- `prisma/migrations/20260813013758_phase3_layout_structured/` — thêm 2 cột Json.
- `tests/fixtures.ts` (sửa) — thêm `makeTwoColumnPdf()`.

### Sửa
- `src/infrastructure/parsing/resume-parser.ts` — thu thập tọa độ/font, trả `ParsedResumeDocument`.
- `src/domain/resume-parsing.ts` — `extractCandidateInfo(text, blocks?)` spatial location.
- `src/services/parse.service.ts` — consume `ParsedResumeDocument`, build + persist structured/warnings.
- `src/app/(app)/applications/[id]/page.tsx` — đọc warnings từ DB + query string.
- `src/app/(app)/applications/new/page.tsx` + `upload-form.tsx` — sync quy ước `<Họ tên>_<Vị trí>`.
- `prisma/schema.prisma` — `ResumeFile.parseWarnings Json?` + `structuredResume Json?`.
- Docs: `.docs/PHASE_3_LAYOUT_REVIEW_BY_CODEX.md` (Agent Response + gate), `.docs/PHASE_3_ARCHITECTURE.md`, `.docs/TASKS.md`, `.docs/COPILOT_HANDOFF.md`.

## 2. Layout model & thuật toán ordering (`src/domain/resume-layout.ts`, PURE)

### Types
- `ResumeTextBlock { page, text, x, y, width, height, fontSize, hasEOL }`
  - `x = e`, `y = f` từ pdfjs transform `[a,b,c,d,e,f]` (gốc dưới-trái); `fontSize = |d| || height`.
- `ParsedResumeDocument { blocks: ResumeTextBlock[]; orderedText: string }` — giữ block tọa độ + text đã order.
- `StructuredResume { header?, contact?, profile?, skills[], education[], experience[], projects[], otherSections[], warnings[] }`.

### `partitionColumns(blocks)`
- `pageWidth = max(x+width)`, `mid = pageWidth/2`.
- `fullWidth` = block vắt qua midline; `left` = x+width <= mid; `right` = còn lại.
- `isTwoColumn` = có left VÀ right VÀ gutter `rightMin - leftMax > 40`.

### `orderResumeDocument(blocks)`
- 2 cột: fullWidth/header trước (trên→dưới) → cột trái → cột phải.
- 1 cột: giữ thứ tự trên→dưới.
- Không mất text (mỗi block thuộc đúng 1 nhóm; `groupBlocksIntoLines` gom theo y trong tolerance 6, sort theo x).

## 3. Structured Phase 4 input (`buildStructuredResume`)

- Best-effort section bucketing trên `orderedText`.
- `SECTION_KEYWORDS` gồm tiếng Anh + tiếng Việt strip-dấu: `ky nang, kinh nghiem, hoc van, giao duc, du an, muc tieu, gioi thieu, mo ta, so thich, chung chi, ngon ngu, lien he`.
- `toItems` tách item theo regex ngày `[-–—](19|20)\d{2}`.
- CV 2 cột → thêm warning `LAYOUT_ORDER_UNCERTAIN` vào `warnings`.
- Persist vào `ResumeFile.structuredResume` (JSON-safe: `JSON.parse(JSON.stringify(...))`).

## 4. Spatial label/value — location (P2.1)

- `findValueNearLabel(blocks, labels)`: tìm block value gần label nhất theo `|dx|+|dy|` trong `Y_TOLERANCE*4` (24px). Cùng hàng (`|dy|<=6`) → `HIGH`; dòng kế → `MEDIUM`.
- `extractCandidateInfo(text, blocks?)`: nếu có blocks → spatial trước; text fallback giữ nguyên hành vi cũ (same-line `label: value` → HIGH).

## 5. Warning persistence (P2.2)

- `ResumeFile.parseWarnings Json?` lưu array warning (gồm `LAYOUT_ORDER_UNCERTAIN`, `CANDIDATE_EMAIL_CONFLICT`).
- Transaction trong `parse.service.ts` persist `parseWarnings` + `structuredResume` cùng `parsedText`/`parseStatus`.
- Trang detail đọc warnings từ DB `resumeFile.parseWarnings` hợp nhất với query string `?warn=`, nên sống sót khi refresh/reopen.

## 6. Fixture 2 cột (P2.3)

- `makeTwoColumnPdf()`: MediaBox 612x792 (midline 306), header full-width + sidebar trái (Email/Phone/Địa chỉ/KỸ NĂNG) + cột phải (KINH NGHIỆM/HỌC VẤN).
- Content stream cố ý ghi sidebar trước header/main → tái tạo bug Canva (thứ tự luồng != thứ tự thị giác).

## 7. Filename convention (P1.2, accepted)

- `extractNameFromFileName` giữ trả `HIGH` (filename = nguồn chính theo business).
- Sync format tài liệu/UI/comment sang `<Họ tên>_<Vị trí>.<ext>` (vd `Than_Vinh_Trong_Frontend_Engineer.pdf`); function order-agnostic nên vẫn đọc được biến thể.

## 8. Kết quả verify

- `npm test`: **81/81** (72 cũ + 9 layout mới).
- `npm run lint`: sạch (0 errors, 0 warnings — đã xoá destructure `a,b,c` thừa trong parser).
- `npm run build`: OK.
- `npx prisma validate`: hợp lệ.
- Browser smoke (CV thật `2026_AI Course_ThanVinhTrong.pdf`, single-column):
  - Re-parse thành công; `parseWarnings` = `[]` (CV này không phát hiện 2 cột), `structuredResume` persist (header name "THÂN V Ĩ NH TR Ọ NG", title "DATA SCIENCE INTERN", contact email/phone/links).
  - Trang detail render từ DB không lỗi (xác nhận đường đọc DB của warnings).

## 9. Rủi ro còn lại (đã ghi review doc)

1. pdfjs hỏng dấu tiếng Việt với font KHÔNG nhúng (Helvetica trong fixture): "KINH NGHIỆM"→"KINH NGHI˘M". Test match ASCII substring. CV thật embed font nên trích OK.
2. Section detection best-effort: CV thật này header/contact đúng, nhưng skills/experience/projects rỗng (tiêu đề section không khớp keyword) → tinh chỉnh ở Phase 4.
3. Chưa có CV thật 2 cột để smoke end-to-end — được cover bằng fixture test.
4. OCR là non-goal: fallback cho PDF scan/text rỗng để Phase 3.1.
