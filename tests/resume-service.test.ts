import { describe, it, expect } from "vitest";
import {
  buildContentDisposition,
  buildInlineDisposition,
  sanitizeFilename,
} from "@/services/resume.service";

describe("resume.service — Content-Disposition (download vs preview)", () => {
  it("buildContentDisposition uses attachment (download mặc định)", () => {
    const d = buildContentDisposition("Than Vinh Trong.pdf");
    expect(d.startsWith("attachment; ")).toBe(true);
    expect(d).toContain("filename=\"Than_Vinh_Trong.pdf\"");
    expect(d).toContain("filename*=UTF-8''Than_Vinh_Trong.pdf");
  });

  it("buildInlineDisposition uses inline (xem trước trong iframe)", () => {
    const d = buildInlineDisposition("Than Vinh Trong.pdf");
    expect(d.startsWith("inline; ")).toBe(true);
    expect(d).toContain("filename=\"Than_Vinh_Trong.pdf\"");
  });

  it("ascii part loại ký tự không in được, utf8 part giữ nguyên đã encode", () => {
    const d = buildInlineDisposition("Hoàng Nguyễn Tấn Phát cv.pdf");
    // ascii fallback thay ký tự có dấu bằng "_"
    expect(d).toMatch(/filename="[A-Za-z0-9_.]+"/);
    // filename* giữ nguyên Unicode đã percent-encode
    expect(d).toMatch(/filename\*=UTF-8''Ho%C3%A0ng/);
  });

  it("sanitizeFilename bỏ path separator và ký tự nguy hiểm", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd"); // chi giu segment cuoi, chong path traversal
    expect(sanitizeFilename('a"b<c>d')).toBe("abcd");
    expect(sanitizeFilename("")).toBe("resume");
  });
});
