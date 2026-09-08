import { z } from "zod";

// Derived inbox views only. These values do not represent or replace workflow status.
export const OperationalViewSchema = z.enum([
  "UNVIEWED",
  "PROCESSING",
  "READY_FOR_REVIEW",
  "FAILED",
  "SHORTLISTED",
  "INTERVIEW",
]);
export type OperationalView = z.infer<typeof OperationalViewSchema>;

export const FunnelStageSchema = z.enum([
  "RECEIVED",
  "PARSED",
  "EVALUATED",
  "VIEWED",
  "SHORTLISTED",
  "INTERVIEW",
]);
export type FunnelStage = z.infer<typeof FunnelStageSchema>;

export type FunnelCounts = Record<FunnelStage, number>;

export interface FunnelStageMetric {
  stage: FunnelStage;
  count: number;
  rate: number;
}

export function buildFunnelMetrics(counts: FunnelCounts): FunnelStageMetric[] {
  const received = counts.RECEIVED;
  return FunnelStageSchema.options.map((stage) => ({
    stage,
    count: counts[stage],
    rate: received === 0 ? 0 : Math.round((counts[stage] / received) * 100),
  }));
}
