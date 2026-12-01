import { useQuery } from "@tanstack/react-query";
import { AlertCircle, BatteryCharging, Bot, Loader2 } from "lucide-react";

import { apiRequest } from "../../lib/api";
import { formatUtcTimestamp } from "../../lib/format";
import type { Shuttle } from "../../lib/types";
import { useAuth } from "../auth/AuthContext";

export function ShuttlePage() {
  const { token } = useAuth();

  const shuttleQuery = useQuery({
    queryKey: ["shuttle"],
    queryFn: () => apiRequest<Shuttle>("/api/shuttle/"),
    enabled: Boolean(token),
    refetchInterval: 2000,
    refetchIntervalInBackground: false,
  });

  if (shuttleQuery.isPending) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading shuttle status...</span>
      </div>
    );
  }

  if (shuttleQuery.isError && !shuttleQuery.data) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
      >
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{shuttleQuery.error.message}</span>
      </div>
    );
  }

  const shuttle = shuttleQuery.data;
  if (!shuttle) {
    return null;
  }

  const battery = shuttle.battery_percentage;
  const batteryColor =
    battery >= 50 ? "bg-emerald-600" : battery >= 20 ? "bg-amber-600" : "bg-rose-600";
  const statusUpper = shuttle.status.toUpperCase();
  const statusClasses =
    statusUpper === "IDLE" || statusUpper === "ONLINE" || statusUpper === "ACTIVE"
      ? "bg-emerald-100 text-emerald-800"
      : statusUpper === "CHARGING"
        ? "bg-amber-100 text-amber-800"
        : "bg-rose-100 text-rose-800";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Shuttle Status</h1>
        <p className="text-sm text-slate-600">
          Live database-backed telemetry for the warehouse transfer shuttle operating through A1.
        </p>
      </div>

      {shuttleQuery.isError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Live refresh paused ({shuttleQuery.error.message}). Showing last known state.</span>
        </div>
      )}

      <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <Bot className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Shuttle Identifier
              </p>
              <p className="text-xl font-bold text-slate-900" data-testid="shuttle-identifier">
                {shuttle.identifier}
              </p>
            </div>
          </div>

          <span
            data-testid="shuttle-status"
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide ${statusClasses}`}
          >
            {shuttle.status}
          </span>
        </div>

        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
              <BatteryCharging className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Battery Level
            </span>
            <span className="text-lg font-bold text-slate-900" data-testid="shuttle-battery">
              {battery}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={battery}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Shuttle battery percentage"
            className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className={`h-full rounded-full transition-all ${batteryColor}`}
              style={{ width: `${battery}%` }}
            />
          </div>

          <p className="pt-2 text-xs text-slate-500">
            Last DB update (UTC): {formatUtcTimestamp(shuttle.updated_at)} UTC
          </p>
        </div>
      </div>
    </div>
  );
}
