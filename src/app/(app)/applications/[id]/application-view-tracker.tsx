"use client";

import { useEffect, useRef } from "react";

export function ApplicationViewTracker({
  applicationId,
}: {
  applicationId: string;
}) {
  const tracked = useRef(false);

  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    void fetch(`/api/applications/${applicationId}/view`, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
    }).catch(() => {
      // Tracking is best effort and must never block access to candidate details.
    });
  }, [applicationId]);

  return null;
}
