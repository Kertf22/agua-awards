"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Keep one SSE subscription per root layout across client navigations. */
export function RealtimeUpdates() {
  const router = useRouter();

  useEffect(() => {
    const source = new EventSource("/api/change");
    let timer: number | undefined;
    let missedUpdates = false;

    function scheduleRefresh() {
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        router.refresh();
      }, 250);
    }

    source.onmessage = ({ data }) => {
      let message: unknown;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      if (message && typeof message === "object" && "action" in message && message.action === "update") {
        scheduleRefresh();
      }
    };
    source.onerror = () => { missedUpdates = true; };
    source.onopen = () => {
      if (missedUpdates) scheduleRefresh();
      missedUpdates = false;
    };

    return () => {
      source.close();
      window.clearTimeout(timer);
    };
  }, [router]);

  return null;
}
