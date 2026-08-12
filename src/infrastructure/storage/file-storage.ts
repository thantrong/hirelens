// FileStorage abstraction (ADR-008): local private disk (MVP) -> S3/R2 khi deploy.
// CV la PII: luu trong storage/resumes/ (private), KHONG nam trong public/.
// DB chi luu storageKey - khong bao gio public URL.
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";

export interface StoredFile {
  key: string;
}

export interface FileInput {
  fileName: string;
  buffer: Buffer;
  mimeType: string;
}

export interface FileStorage {
  save(input: FileInput): Promise<StoredFile>;
  read(key: string): Promise<{ buffer: Buffer; mimeType: string }>;
  delete(key: string): Promise<void>;
}

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".txt": "text/plain",
};

export class LocalFileStorage implements FileStorage {
  constructor(
    private baseDir: string = process.env.STORAGE_DIR ??
      path.join(process.cwd(), "storage", "resumes"),
  ) {}

  private resolve(key: string): string {
    // resolve ca hai ve absolute truoc khi so sanh (baseDir co the la relative)
    const base = path.resolve(this.baseDir);
    const full = path.resolve(base, key);
    if (full !== base && !full.startsWith(base + path.sep)) {
      throw new Error("Invalid storage key");
    }
    return full;
  }

  async save(input: FileInput): Promise<StoredFile> {
    const ext = path.extname(input.fileName).toLowerCase();
    const key = `${randomUUID()}${ext}`;
    await fs.mkdir(this.baseDir, { recursive: true });
    await fs.writeFile(this.resolve(key), input.buffer);
    return { key };
  }

  async read(key: string): Promise<{ buffer: Buffer; mimeType: string }> {
    const buffer = await fs.readFile(this.resolve(key));
    const ext = path.extname(key).toLowerCase();
    return { buffer, mimeType: MIME_BY_EXT[ext] ?? "application/octet-stream" };
  }

  async delete(key: string): Promise<void> {
    await fs.unlink(this.resolve(key)).catch(() => {
      /* khong loi neu chua ton tai */
    });
  }
}

export const fileStorage: FileStorage = new LocalFileStorage();
