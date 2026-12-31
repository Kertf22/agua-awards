"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function RefreshAtClose({ deadline }: { deadline: number }) {
  const router = useRouter();
  useEffect(() => {
    let timer: number;
    function schedule() {
      const remaining = deadline - Date.now();
      if (remaining <= 0) router.refresh();
      else timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647));
    }
    schedule();
    return () => window.clearTimeout(timer);
  }, [deadline, router]);
  return null;
}
