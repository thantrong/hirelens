"use client";

// Khung xem truoc CV bang PDF viewer cua trinh duyet (iframe).
//  - CV 1 trang  -> iframe cao dung theo trang (do rong thuc te - overhead cua
//                   PDF viewer), xem full, khong scroll, khong con trang trong.
//  - CV >= 2 trang -> iframe do cao co dinh (70vh), cuon trong.
// Doc thong tin PDF tu `?info=1` (so trang + kich thuoc trang dau).
import { useEffect, useRef, useState } from "react";
import { Loader2, AlertTriangle, Download } from "lucide-react";

type PdfInfo = { pageCount: number; pageWidth: number; pageHeight: number };

// Voi `#zoom=page-width` trang fill dung chieu rong iframe; chi con lai
// 1 phan margin rat nho cua Chrome PDF viewer quanh trang -> tru bot vai px
// de khong con trang trong duoi. Dieu chinh hang so nay neu can.
const VIEWER_OVERHEAD_PX = 8;

export function ResumePdfFrame({
  infoUrl,
  src,
}: {
  infoUrl: string;
  src: string;
}) {
  const [info, setInfo] = useState<PdfInfo | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [boxWidth, setBoxWidth] = useState(0);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(infoUrl, { credentials: "same-origin" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as PdfInfo;
        if (cancelled) return;
        setInfo(data);
        setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [infoUrl]);

  // Do chinh xac chieu rong iframe de tinh cao cho trang don.
  useEffect(() => {
    if (state !== "ready" || !info || info.pageCount !== 1) return;
    const el = frameRef.current;
    if (!el) return;
    const update = () => setBoxWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [state, info]);

  if (state === "error" || (state === "ready" && !info)) {
    return (
      <div className="mt-2 flex flex-col items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        <p className="flex items-center gap-2">
          <AlertTriangle className="size-4" /> Không thể hiển thị trước CV.
        </p>
        <a href={src} className="inline-flex items-center gap-1 font-medium underline">
          <Download className="size-3.5" /> Tải xuống để xem
        </a>
      </div>
    );
  }

  if (state === "loading") {
    return (
      <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Đang chuẩn bị bản xem trước…
      </div>
    );
  }

  if (!info) return null;

  // 1 trang: cao = rong * ty le trang - overhead viewer (fit-width, khong scroll).
  // >= 2 trang: cao co dinh -> cuon trong iframe.
  const single = info.pageCount === 1;
  const singleHeight =
    boxWidth > 0
      ? Math.max(200, Math.round(boxWidth * (info.pageHeight / info.pageWidth)) - VIEWER_OVERHEAD_PX)
      : "70vh";

  return (
    <iframe
      ref={frameRef}
      src={`${src}#toolbar=0&navpanes=0&zoom=page-width`}
      title="Xem trước CV"
      className="mt-2 w-full rounded-md border border-border bg-white"
      style={{
        display: "block",
        height: single ? singleHeight : "70vh",
      }}
    />
  );
}
