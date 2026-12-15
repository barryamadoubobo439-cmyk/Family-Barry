"use client";

import { useState, useTransition } from "react";
import { syncCloudflareUsage } from "@/app/(app)/administration/actions";

export function SyncUsageButton() {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn-secondary"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await syncCloudflareUsage();
            setMessage(
              r.ok
                ? `Relevé Cloudflare : ${Math.round(r.minutes).toLocaleString("fr-FR")} minutes ce cycle.`
                : r.error,
            );
          })
        }
      >
        {pending ? "Relevé en cours…" : "↻ Relever la consommation Cloudflare"}
      </button>
      {message && (
        <p className="text-sm text-stone-600" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
