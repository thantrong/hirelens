import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfjs-dist loads its worker via a dynamic import; keep it external so
  // the pdf.worker.mjs module resolves from node_modules instead of a
  // Turbopack chunk that doesn't exist at runtime.
  serverExternalPackages: ["pdfjs-dist"],
};

export default nextConfig;
