// Provider factory (Phase 5.5). Validate env tai thoi diem goi (init), khong
// luc import - handler/worker tests dung fake provider (vi.mock) khong can
// Gmail credentials.
import type { OutboundEmailProvider } from "@/infrastructure/outbound/outbound-provider";
import {
  createGmailSendProvider,
} from "@/infrastructure/outbound/gmail-send.provider";

export { OutboundProviderError } from "@/infrastructure/outbound/outbound-provider";
export type {
  OutboundEmailMessage,
  OutboundEmailProvider,
  OutboundProviderName,
  OutboundSendResult,
} from "@/infrastructure/outbound/outbound-provider";
export {
  buildRawMessage,
  createGmailSendProvider,
  encodeRfc2047,
  GmailSendProvider,
} from "@/infrastructure/outbound/gmail-send.provider";

let cached: OutboundEmailProvider | null = null;

// Singleton de 1 request khong tao nhieu provider (moi provider chi giu config,
// khong giu token). force=true de test recreate sau khi doi config.
// Async vi factory doc SystemSetting (DB) truoc khi fallback env.
export async function getOutboundEmailProvider(
  force = false,
): Promise<OutboundEmailProvider> {
  if (!force && cached) return cached;
  const provider = await createGmailSendProvider();
  cached = provider;
  return provider;
}

export function resetOutboundProviderCacheForTests(): void {
  cached = null;
}
