// Fake CV fixtures (P1.2): sinh PDF/DOCX hop le de test parser.
// Khong dung CV that - user yeu cau chi test tren CV that o browser.
import JSZip from "jszip";

const escPdf = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

// Build PDF toi gian co xref offset dung (ASCII -> byte length == char length).
function buildPdf(contentStream: string): Buffer {
  const objects: Record<number, string> = {
    1: "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    2: "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    3: "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    4: `4 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    5: "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  };

  let out = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 1; i <= 5; i++) {
    offsets[i] = out.length;
    out += objects[i];
  }
  const xrefStart = out.length;
  out += "xref\n0 6\n0000000000 65535 f \n";
  for (let i = 1; i <= 5; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(out, "ascii");
}

// Moi dong = 1 text line trong PDF (PDFTextContentItem co hasEOL).
export function makePdf(lines: string[]): Buffer {
  const content = lines
    .map((l, i) => `BT /F1 12 Tf 72 ${740 - i * 20} Td (${escPdf(l)}) Tj ET`)
    .join("\n");
  return buildPdf(content);
}

// PDF khong co lop text -> parser ra empty -> PARSE_EMPTY.
export function makeEmptyPdf(): Buffer {
  return buildPdf("q\nQ\n");
}

// PDF hai cot (P2.3): header full-width + sidebar trai + cot chinh phai.
// Stream order CO Y ghi sidebar truoc, roi header, roi cot phai (mô phỏng bug
// Canva: thứ tự luồng != thứ tự thị giác). MediaBox 612x792 -> midline 306.
export function makeTwoColumnPdf(): Buffer {
  // [x, y, text] — thứ tự dòng = thứ tự trong content stream (scrambled).
  const lines: Array<[number, number, string]> = [
    // 1. sidebar trai (viết TRƯỚC header trong stream)
    [50, 600, "Email: a@b.com"],
    [50, 580, "Phone: 0901234567"],
    [50, 560, "Địa chỉ: Da Nang"],
    [50, 520, "KỸ NĂNG"],
    [50, 500, "TypeScript"],
    [50, 480, "React"],
    // 2. header full-width (text đủ rộng để vắt qua midline 306)
    [150, 740, "NGUYEN VAN A - FRONTEND ENGINEER"],
    // 3. cot chinh phai
    [320, 620, "KINH NGHIỆM"],
    [320, 600, "Công ty A - 2020 - 2023"],
    [320, 580, "Xây dashboard phân tích"],
    [320, 540, "HỌC VẤN"],
    [320, 520, "ĐH Bách Khoa - 2019"],
  ];
  const content = lines
    .map(([x, y, t]) => `BT /F1 12 Tf ${x} ${y} Td (${escPdf(t)}) Tj ET`)
    .join("\n");
  return buildPdf(content);
}

// DOCX toi gian: [Content_Types].xml + _rels/.rels + word/document.xml (jszip).
export async function makeDocx(text: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.folder("_rels")!.file(
    ".rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  const paragraphs = text
    .split("\n")
    .map((line) => {
      const t = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
    })
    .join("");
  zip.folder("word")!.file(
    "document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
