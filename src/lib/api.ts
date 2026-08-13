import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// P2.2: Chi cac domain error DA BIET moi duoc tra message cho client.
// Unknown error (Prisma/filesystem/internal) -> log o server, client chi nhan
// "Internal server error". Khong de lo chi tiet noi bo.
const KNOWN_STATUS_BY_PREFIX: Array<[string, number]> = [
  // 400 - invalid input
  ["RESUME_REQUIRED", 400],
  ["JOB_ID_REQUIRED", 400],
  // 403 - authorization
  ["FORBIDDEN", 403],
  // 404 - not found
  ["APP_NOT_FOUND", 404],
  ["JOB_NOT_FOUND", 404],
  ["RESUME_NOT_FOUND", 404],
  // 409 - conflict (trang thai dong / parse khong cho phep / email trung)
  ["JOB_CLOSED", 409],
  ["PARSE_NOT_ALLOWED", 409],
  ["CANDIDATE_EMAIL_CONFLICT", 409],
  // 422 - unprocessable (nghiep vu / input khong hop le)
  ["INVALID_TRANSITION", 422],
  ["UNSUPPORTED_FILE_TYPE", 422],
  ["FILE_TOO_LARGE", 422],
  ["CONTENT_REQUIRED", 422],
  ["EVALUATION_NOT_FOR_APPLICATION", 422],
  ["FILE_TYPE_MISMATCH", 422],
  ["EMPTY_FILE", 400],
  ["_REQUIRED", 422],
];

function knownErrorStatus(message: string): number | null {
  for (const [prefix, status] of KNOWN_STATUS_BY_PREFIX) {
    if (message.startsWith(prefix)) return status;
  }
  return null;
}

export function handleServiceError(e: unknown) {
  if (e instanceof ZodError) {
    return NextResponse.json({ error: "Invalid input", issues: e.issues }, { status: 400 });
  }
  const message = e instanceof Error ? e.message : "";
  const status = knownErrorStatus(message);
  if (status !== null) {
    return NextResponse.json({ error: message }, { status });
  }
  // Unknown error: log server-side, khong lo message noi bo
  console.error("[handleServiceError] Unhandled error:", e);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
