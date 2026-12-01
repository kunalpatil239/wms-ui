import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowDown, ArrowUp, ArrowUpDown, Loader2, Search } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { apiRequest } from "../../lib/api";
import { formatUtcTimestamp } from "../../lib/format";
import type { DashboardResponse } from "../../lib/types";
import { useAuth } from "../auth/AuthContext";

type SortKey = "location_code" | "pallet_number" | "quantity" | "loaded_at";

export function DashboardPage() {
  const { token } = useAuth();
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("location_code");
  const [sortAsc, setSortAsc] = useState(true);

  const dashboardQuery = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiRequest<DashboardResponse>("/api/dashboard/"),
    enabled: Boolean(token),
    refetchInterval: 2000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  const filteredPallets = useMemo(() => {
    const pallets = dashboardQuery.data?.pallets ?? [];
    const q = search.trim().toLowerCase();
    const matched = q
      ? pallets.filter(
          (p) =>
            (p.location_code ?? "").toLowerCase().includes(q) ||
            p.pallet_number.toLowerCase().includes(q) ||
            p.barcode.toLowerCase().includes(q) ||
            p.item_name.toLowerCase().includes(q),
        )
      : [...pallets];

    matched.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "quantity") {
        cmp = a.quantity - b.quantity;
      } else if (sortKey === "loaded_at") {
        cmp = a.loaded_at.localeCompare(b.loaded_at);
      } else if (sortKey === "pallet_number") {
        cmp = a.pallet_number.localeCompare(b.pallet_number);
      } else {
        cmp = (a.location_code ?? "").localeCompare(b.location_code ?? "");
      }
      return sortAsc ? cmp : -cmp;
    });
    return matched;
  }, [dashboardQuery.data?.pallets, search, sortKey, sortAsc]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  if (dashboardQuery.isPending) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading auditor dashboard...</span>
      </div>
    );
  }

  if (dashboardQuery.isError && !dashboardQuery.data) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
      >
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{dashboardQuery.error.message}</span>
      </div>
    );
  }

  const data = dashboardQuery.data;
  if (!data) {
    return null;
  }

  const chartData = data.history.map((point) => ({
    ...point,
    label: point.is_today ? "Today" : point.date.slice(5),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Auditor Dashboard</h1>
        <p className="text-sm text-slate-600">{data.window_definition}</p>
      </div>

      {dashboardQuery.isError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Live sync paused ({dashboardQuery.error.message}). Showing last known state.</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Occupied Storage
          </p>
          <p className="mt-1 text-3xl font-bold text-rose-700" data-testid="dash-occupied-count">
            {data.occupied_count}{" "}
            <span className="text-base font-medium text-slate-500">/ {data.capacity}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Free Capacity
          </p>
          <p className="mt-1 text-3xl font-bold text-emerald-700" data-testid="dash-free-count">
            {data.free_count}{" "}
            <span className="text-base font-medium text-slate-500">/ {data.capacity}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Utilization</p>
          <p className="mt-1 text-3xl font-bold text-slate-900" data-testid="dash-utilization">
            {data.utilization_pct}%
          </p>
        </div>
      </div>

      {/* 7-Day Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">7-Day Occupancy & Free Capacity</h2>
            <p className="text-xs text-slate-500">
              Timezone: {data.timezone} — T-6..T-1 reflect end-of-day stock; Today reflects live
              occupancy.
            </p>
          </div>
        </div>

        <div
          role="img"
          aria-label="7-day warehouse occupancy and free capacity stacked bar chart"
          className="h-72 w-full"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              accessibilityLayer={false}
              margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" interval={0} tick={{ fontSize: 11 }} />
              <YAxis domain={[0, data.capacity]} allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip
                labelFormatter={(_label, payload) => {
                  const point = payload?.[0]?.payload as
                    | { date?: string; is_today?: boolean }
                    | undefined;
                  if (!point?.date) {
                    return "";
                  }
                  return point.is_today ? `${point.date} (Today)` : point.date;
                }}
              />
              <Legend />
              <Bar dataKey="occupied" name="Occupied" stackId="cap" fill="#e11d48" />
              <Bar dataKey="free" name="Free" stackId="cap" fill="#047857" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <p className="sr-only">
          7-day capacity summary:{" "}
          {data.history.map((h) => `${h.date}: ${h.occupied} occupied, ${h.free} free`).join("; ")}
        </p>
      </section>

      {/* Current Pallets Inspection Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            Active Pallets ({filteredPallets.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter location, pallet, barcode..."
              aria-label="Filter active pallets"
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table
            data-testid="pallets-table"
            className="min-w-full divide-y divide-slate-200 text-left text-sm"
          >
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th
                  scope="col"
                  aria-sort={
                    sortKey === "location_code" ? (sortAsc ? "ascending" : "descending") : "none"
                  }
                  className="px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("location_code")}
                    className="inline-flex items-center gap-1"
                  >
                    <span>Location</span>
                    {sortKey === "location_code" ? (
                      sortAsc ? (
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortKey === "pallet_number" ? (sortAsc ? "ascending" : "descending") : "none"
                  }
                  className="px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("pallet_number")}
                    className="inline-flex items-center gap-1"
                  >
                    <span>Pallet</span>
                    {sortKey === "pallet_number" ? (
                      sortAsc ? (
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Barcode
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Item
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortKey === "quantity" ? (sortAsc ? "ascending" : "descending") : "none"
                  }
                  className="px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("quantity")}
                    className="inline-flex items-center gap-1"
                  >
                    <span>Qty</span>
                    {sortKey === "quantity" ? (
                      sortAsc ? (
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Loaded By
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortKey === "loaded_at" ? (sortAsc ? "ascending" : "descending") : "none"
                  }
                  className="px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("loaded_at")}
                    className="inline-flex items-center gap-1"
                  >
                    <span>Loaded At (UTC)</span>
                    {sortKey === "loaded_at" ? (
                      sortAsc ? (
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPallets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                    No matching pallets in stock.
                  </td>
                </tr>
              ) : (
                filteredPallets.map((pallet) => (
                  <tr key={pallet.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      {pallet.location_code ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {pallet.pallet_number}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-700">
                      {pallet.barcode}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{pallet.item_name}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{pallet.quantity}</td>
                    <td className="px-3 py-2.5 text-slate-600">{pallet.loaded_by ?? "—"}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">
                      {formatUtcTimestamp(pallet.loaded_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Stock Movements */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="mb-3 text-lg font-bold text-slate-900">Recent Stock Movements</h2>
        <div className="overflow-x-auto">
          <table
            data-testid="movements-table"
            className="min-w-full divide-y divide-slate-200 text-left text-sm"
          >
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Time (UTC)
                </th>
                <th scope="col" className="px-3 py-2">
                  Type
                </th>
                <th scope="col" className="px-3 py-2">
                  Location
                </th>
                <th scope="col" className="px-3 py-2">
                  Pallet
                </th>
                <th scope="col" className="px-3 py-2">
                  Item
                </th>
                <th scope="col" className="px-3 py-2">
                  Qty
                </th>
                <th scope="col" className="px-3 py-2">
                  User
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recent_movements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                    No stock movements recorded yet.
                  </td>
                </tr>
              ) : (
                data.recent_movements.map((move) => (
                  <tr key={move.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-xs text-slate-600">
                      {formatUtcTimestamp(move.occurred_at)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                          move.movement_type === "LOAD"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {move.movement_type}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{move.location_code}</td>
                    <td className="px-3 py-2 text-slate-900">{move.pallet_number}</td>
                    <td className="px-3 py-2 text-slate-700">{move.item_name}</td>
                    <td className="px-3 py-2 text-slate-900">{move.quantity}</td>
                    <td className="px-3 py-2 text-slate-600">{move.performed_by ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
