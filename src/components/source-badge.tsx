import type { DataStatus } from "@/lib/data/types";

const labels: Record<DataStatus, string> = {
  ok: "Verified", delayed: "Delayed", stale: "Stale", unavailable: "Unavailable",
  error: "Source error", demo: "Demo", imported: "Imported",
};

export function SourceBadge({ status, source, asOf }: { status: DataStatus; source: string; asOf?: string | null }) {
  return <span className="badge" data-status={status} title={source + (asOf ? ` · As of ${asOf}` : "")}>{labels[status]}</span>;
}
