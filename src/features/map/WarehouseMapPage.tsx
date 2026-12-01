import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { z } from "zod";

import { Dialog } from "../../components/Dialog";
import { ApiError, apiRequest } from "../../lib/api";
import { formatUtcTimestamp } from "../../lib/format";
import type {
  LoadPalletInput,
  LoadPalletResponse,
  Pallet,
  StorageLocation,
  UnloadPalletInput,
  UnloadPalletResponse,
  WarehouseMapResponse,
} from "../../lib/types";
import { useAuth } from "../auth/AuthContext";

const loadSchema = z.object({
  pallet_number: z.string().trim().min(1, "Pallet number is required.").max(64),
  barcode: z.string().trim().min(1, "Barcode is required.").max(128),
  item_name: z.string().trim().min(1, "Item/product name is required.").max(255),
  quantity: z.coerce
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be at least 1.")
    .max(1_000_000, "Quantity cannot exceed 1,000,000."),
  location_code: z.string().trim().min(2, "Destination location is required."),
});

interface LoadFormState {
  pallet_number: string;
  barcode: string;
  item_name: string;
  quantity: string;
  location_code: string;
}

const EMPTY_FORM: LoadFormState = {
  pallet_number: "",
  barcode: "",
  item_name: "",
  quantity: "1",
  location_code: "",
};

const ROWS = [1, 2, 3, 4, 5] as const;

export function WarehouseMapPage() {
  const { user, token } = useAuth();
  const queryClient = useQueryClient();
  const canOperate = user?.role === "admin" || user?.role === "technician";
  const detailsPanelRef = useRef<HTMLElement>(null);

  const [inspectedCode, setInspectedCode] = useState<string | null>(null);
  const [inspectedWasPallet, setInspectedWasPallet] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [loadDialogOpen, setLoadDialogOpen] = useState(false);
  const [loadForm, setLoadForm] = useState<LoadFormState>(EMPTY_FORM);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [unloadTarget, setUnloadTarget] = useState<{
    locationCode: string;
    pallet: Pallet;
  } | null>(null);
  const [unloadError, setUnloadError] = useState<string | null>(null);

  const mapQuery = useQuery({
    queryKey: ["warehouse-map"],
    queryFn: () => apiRequest<WarehouseMapResponse>("/api/warehouse/map/"),
    enabled: Boolean(token),
    refetchInterval: 2000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  const loadMutation = useMutation({
    mutationFn: (payload: LoadPalletInput) =>
      apiRequest<LoadPalletResponse>("/api/warehouse/load/", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: async (res) => {
      setLoadDialogOpen(false);
      setLoadForm(EMPTY_FORM);
      setLoadError(null);
      setBanner({ type: "success", text: res.detail });
      setInspectedCode(res.location_code);
      setInspectedWasPallet(res.pallet.pallet_number);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["warehouse-map"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
    onError: async (err) => {
      if (err instanceof ApiError) {
        setLoadError(err.message);
        if (err.code === "location_occupied") {
          await queryClient.invalidateQueries({ queryKey: ["warehouse-map"] });
        }
      } else {
        setLoadError("Failed to load pallet.");
      }
    },
  });

  const unloadMutation = useMutation({
    mutationFn: (payload: UnloadPalletInput) =>
      apiRequest<UnloadPalletResponse>("/api/warehouse/unload/", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: async (res) => {
      setUnloadTarget(null);
      setUnloadError(null);
      setInspectedCode(null);
      setInspectedWasPallet(null);
      setBanner({ type: "success", text: res.detail });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["warehouse-map"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
    },
    onError: async (err) => {
      if (err instanceof ApiError) {
        if (err.code === "stale_occupant" || err.code === "location_empty") {
          setUnloadTarget(null);
          setUnloadError(null);
          setInspectedWasPallet(null);
          setBanner({ type: "error", text: err.message });
          await queryClient.invalidateQueries({ queryKey: ["warehouse-map"] });
          return;
        }
        setUnloadError(err.message);
      } else {
        setUnloadError("Failed to unload pallet.");
      }
    },
  });

  const locations = mapQuery.data?.locations ?? [];
  const freeStorageLocations = useMemo(
    () => locations.filter((loc) => !loc.is_transfer_point && !loc.is_occupied),
    [locations],
  );

  const selectedLocationMissingFromFree = Boolean(
    loadForm.location_code &&
    !freeStorageLocations.some((loc) => loc.code === loadForm.location_code),
  );

  const inspectedLocation: StorageLocation | null = useMemo(() => {
    if (!inspectedCode) {
      return null;
    }
    return locations.find((loc) => loc.code === inspectedCode) ?? null;
  }, [inspectedCode, locations]);

  function openLoadDialog(preselectedCode?: string) {
    const defaultCode = preselectedCode ?? freeStorageLocations[0]?.code ?? "";
    setLoadForm({ ...EMPTY_FORM, location_code: defaultCode });
    setLoadError(null);
    setLoadDialogOpen(true);
  }

  function scrollToInspectorOnMobile() {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      requestAnimationFrame(() => {
        detailsPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  }

  function handleCellClick(loc: StorageLocation) {
    setBanner(null);
    if (loc.is_transfer_point) {
      setInspectedCode("A1");
      setInspectedWasPallet(null);
      scrollToInspectorOnMobile();
      return;
    }
    if (loc.is_occupied && loc.pallet) {
      setInspectedCode(loc.code);
      setInspectedWasPallet(loc.pallet.pallet_number);
      scrollToInspectorOnMobile();
      return;
    }
    if (canOperate) {
      openLoadDialog(loc.code);
    } else {
      setInspectedCode(loc.code);
      setInspectedWasPallet(null);
      scrollToInspectorOnMobile();
    }
  }

  function handleLoadSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoadError(null);
    if (selectedLocationMissingFromFree) {
      setLoadError(
        `Location ${loadForm.location_code} became occupied. Choose another free location.`,
      );
      return;
    }
    const parsed = loadSchema.safeParse(loadForm);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setLoadError(firstIssue?.message ?? "Please check the Load form fields.");
      return;
    }
    loadMutation.mutate(parsed.data);
  }

  if (mapQuery.isPending) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading warehouse map...</span>
      </div>
    );
  }

  if (mapQuery.isError && !mapQuery.data) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
      >
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{mapQuery.error.message}</span>
      </div>
    );
  }

  const mapData = mapQuery.data;
  if (!mapData) {
    return null;
  }

  const { capacity, occupied_count, free_count } = mapData;
  const inspectedPallet =
    inspectedLocation && !inspectedLocation.is_transfer_point && inspectedLocation.is_occupied
      ? inspectedLocation.pallet
      : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Warehouse Floor Map</h1>
          <p className="text-sm text-slate-600">
            5×5 grid (A1 transfer point + {capacity} storage locations). Syncs automatically within
            5 seconds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void mapQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            <RefreshCw
              className={`h-4 w-4 ${mapQuery.isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>

          {canOperate && (
            <button
              type="button"
              data-testid="load-pallet-btn"
              onClick={() => openLoadDialog()}
              disabled={freeStorageLocations.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Load Pallet</span>
            </button>
          )}
        </div>
      </div>

      {mapQuery.isError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Live sync paused ({mapQuery.error.message}). Showing last known state.</span>
        </div>
      )}

      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          data-testid="map-banner"
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span className="font-semibold text-slate-900" data-testid="map-capacity-summary">
            Occupied: <span className="text-rose-700">{occupied_count}</span> / {capacity}
          </span>
          <span className="font-semibold text-slate-900">
            Free: <span className="text-emerald-700">{free_count}</span> / {capacity}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500 bg-emerald-50 px-2.5 py-1 text-emerald-950">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>FREE (Storage)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500 bg-rose-50 px-2.5 py-1 text-rose-950">
            <Package className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
            <span>OCCUPIED (Storage)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-sky-500 bg-sky-50 px-2.5 py-1 text-sky-950">
            <ArrowLeftRight className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
            <span>TRANSFER (A1)</span>
          </span>
        </div>
      </div>

      {/* 5x5 Warehouse Grid */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <section
          aria-label="Warehouse 5 by 5 floor grid"
          className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs sm:p-5"
        >
          <div className="mb-2 grid grid-cols-[18px_repeat(5,minmax(0,1fr))] items-center gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 sm:grid-cols-[24px_repeat(5,minmax(0,1fr))] sm:gap-2.5 sm:text-xs">
            <span aria-hidden="true" />
            <span>A</span>
            <span>B</span>
            <span>C</span>
            <span>D</span>
            <span>E</span>
          </div>

          <div className="space-y-1.5 sm:space-y-2.5">
            {ROWS.map((rowNum) => {
              const rowLocations = locations.filter((loc) => loc.row === rowNum);
              return (
                <div
                  key={rowNum}
                  className="grid grid-cols-[18px_repeat(5,minmax(0,1fr))] items-stretch gap-1.5 sm:grid-cols-[24px_repeat(5,minmax(0,1fr))] sm:gap-2.5"
                >
                  <div className="flex items-center justify-center text-[11px] font-semibold text-slate-500 sm:text-xs">
                    {rowNum}
                  </div>

                  {rowLocations.map((loc) => {
                    const isSelected = inspectedCode === loc.code;

                    if (loc.is_transfer_point) {
                      return (
                        <button
                          key={loc.code}
                          type="button"
                          data-testid={`cell-${loc.code}`}
                          aria-pressed={isSelected}
                          onClick={() => handleCellClick(loc)}
                          aria-label={`Location ${loc.code}, transient transfer point`}
                          className={`flex min-h-[72px] min-w-0 flex-col items-start justify-between overflow-hidden rounded-xl border-2 border-dashed border-sky-500 bg-sky-50 p-1.5 text-left text-sky-950 transition hover:bg-sky-100 sm:min-h-[94px] sm:p-2.5 ${
                            isSelected ? "ring-2 ring-slate-900 ring-offset-1" : ""
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="text-xs font-bold sm:text-sm">{loc.code}</span>
                            <ArrowLeftRight
                              className="h-3.5 w-3.5 shrink-0 text-sky-700 sm:h-4 sm:w-4"
                              aria-hidden="true"
                            />
                          </div>
                          <span className="inline-block max-w-full truncate rounded bg-sky-200/80 px-1 py-0.5 text-[9px] font-bold uppercase tracking-tight text-sky-900 sm:px-1.5 sm:text-xs">
                            <span className="sm:hidden" aria-hidden="true">
                              XFER
                            </span>
                            <span className="hidden sm:inline">TRANSFER</span>
                          </span>
                        </button>
                      );
                    }

                    if (loc.is_occupied && loc.pallet) {
                      return (
                        <button
                          key={loc.code}
                          type="button"
                          data-testid={`cell-${loc.code}`}
                          aria-pressed={isSelected}
                          onClick={() => handleCellClick(loc)}
                          aria-label={`Location ${loc.code}, occupied by pallet ${loc.pallet.pallet_number}`}
                          className={`flex min-h-[72px] min-w-0 flex-col items-start justify-between overflow-hidden rounded-xl border-2 border-rose-500 bg-rose-50 p-1.5 text-left text-rose-950 transition hover:bg-rose-100 sm:min-h-[94px] sm:p-2.5 ${
                            isSelected ? "ring-2 ring-slate-900 ring-offset-1" : ""
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="text-xs font-bold sm:text-sm">{loc.code}</span>
                            <Package
                              className="h-3.5 w-3.5 shrink-0 text-rose-700 sm:h-4 sm:w-4"
                              aria-hidden="true"
                            />
                          </div>
                          <div className="w-full min-w-0 space-y-0.5">
                            <span className="inline-block max-w-full truncate rounded bg-rose-200/80 px-1 py-0.5 text-[9px] font-bold uppercase tracking-tight text-rose-900 sm:px-1.5 sm:text-xs">
                              <span className="sm:hidden" aria-hidden="true">
                                OCC
                              </span>
                              <span className="hidden sm:inline">OCCUPIED</span>
                            </span>
                            <p className="truncate text-[10px] font-medium text-rose-900 sm:text-xs">
                              {loc.pallet.pallet_number}
                            </p>
                          </div>
                        </button>
                      );
                    }

                    return (
                      <button
                        key={loc.code}
                        type="button"
                        data-testid={`cell-${loc.code}`}
                        aria-pressed={isSelected}
                        onClick={() => handleCellClick(loc)}
                        aria-label={`Location ${loc.code}, free storage slot`}
                        className={`flex min-h-[72px] min-w-0 flex-col items-start justify-between overflow-hidden rounded-xl border-2 border-emerald-500 bg-emerald-50 p-1.5 text-left text-emerald-950 transition hover:bg-emerald-100 sm:min-h-[94px] sm:p-2.5 ${
                          isSelected ? "ring-2 ring-slate-900 ring-offset-1" : ""
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-bold sm:text-sm">{loc.code}</span>
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0 text-emerald-700 sm:h-4 sm:w-4"
                            aria-hidden="true"
                          />
                        </div>
                        <span className="inline-block max-w-full truncate rounded bg-emerald-200/80 px-1 py-0.5 text-[9px] font-bold uppercase tracking-tight text-emerald-900 sm:px-1.5 sm:text-xs">
                          FREE
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </section>

        {/* Details Inspector Panel */}
        <aside
          ref={detailsPanelRef}
          aria-live="polite"
          aria-label="Location and pallet details"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
          data-testid="location-details-panel"
        >
          <h2 className="text-base font-bold text-slate-900">Location Details</h2>

          {!inspectedLocation ? (
            <p className="mt-3 text-sm text-slate-500">
              Select any location on the 5×5 grid to inspect pallet details
              {canOperate ? " or load/unload stock" : ""}.
            </p>
          ) : inspectedLocation.is_transfer_point ? (
            <div className="mt-3 space-y-2 text-sm text-slate-700">
              <p className="font-semibold text-sky-900">A1 — Transient Transfer Point</p>
              <p>
                Entry and exit point where pallets transfer between A1 and the 24 storage locations.
                Unloading returns a pallet to A1 and removes it from stock immediately.
              </p>
            </div>
          ) : inspectedPallet ? (
            <div className="mt-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold text-slate-900">{inspectedLocation.code}</span>
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                  OCCUPIED
                </span>
              </div>

              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt className="text-slate-500">Pallet Number</dt>
                  <dd className="font-semibold text-slate-900" data-testid="detail-pallet-number">
                    {inspectedPallet.pallet_number}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt className="text-slate-500">Barcode</dt>
                  <dd className="font-mono text-slate-900" data-testid="detail-barcode">
                    {inspectedPallet.barcode}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt className="text-slate-500">Item / Product</dt>
                  <dd className="text-right font-medium text-slate-900" data-testid="detail-item">
                    {inspectedPallet.item_name}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt className="text-slate-500">Quantity</dt>
                  <dd className="font-semibold text-slate-900" data-testid="detail-quantity">
                    {inspectedPallet.quantity}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                  <dt className="text-slate-500">Loaded By</dt>
                  <dd className="text-slate-700">{inspectedPallet.loaded_by ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Loaded At (UTC)</dt>
                  <dd className="text-right text-xs text-slate-700">
                    {formatUtcTimestamp(inspectedPallet.loaded_at)}
                  </dd>
                </div>
              </dl>

              {canOperate && (
                <button
                  type="button"
                  data-testid="unload-pallet-btn"
                  onClick={() => {
                    setUnloadError(null);
                    setUnloadTarget({
                      locationCode: inspectedLocation.code,
                      pallet: inspectedPallet,
                    });
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Unload Pallet</span>
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold text-slate-900">{inspectedLocation.code}</span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  FREE
                </span>
              </div>
              <p className="text-sm text-slate-600">
                {inspectedWasPallet
                  ? `Pallet ${inspectedWasPallet} at ${inspectedLocation.code} was unloaded in another session.`
                  : "This storage location is currently empty."}
              </p>
              {canOperate && (
                <button
                  type="button"
                  onClick={() => openLoadDialog(inspectedLocation.code)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Load into {inspectedLocation.code}</span>
                </button>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Load Pallet Dialog */}
      <Dialog
        open={loadDialogOpen}
        onClose={() => {
          if (!loadMutation.isPending) {
            setLoadDialogOpen(false);
          }
        }}
        title="Load Pallet"
      >
        <form onSubmit={handleLoadSubmit} className="space-y-4">
          {loadError && (
            <div
              role="alert"
              data-testid="load-error"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="load-pallet-number"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Pallet Number
            </label>
            <input
              id="load-pallet-number"
              name="pallet_number"
              type="text"
              value={loadForm.pallet_number}
              onChange={(event) =>
                setLoadForm((prev) => ({ ...prev, pallet_number: event.target.value }))
              }
              disabled={loadMutation.isPending}
              placeholder="e.g. PLT-2001"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label htmlFor="load-barcode" className="mb-1 block text-sm font-medium text-slate-700">
              Barcode
            </label>
            <input
              id="load-barcode"
              name="barcode"
              type="text"
              value={loadForm.barcode}
              onChange={(event) =>
                setLoadForm((prev) => ({ ...prev, barcode: event.target.value }))
              }
              disabled={loadMutation.isPending}
              placeholder="e.g. BC-9002001"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label
              htmlFor="load-item-name"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Item / Product Name
            </label>
            <input
              id="load-item-name"
              name="item_name"
              type="text"
              value={loadForm.item_name}
              onChange={(event) =>
                setLoadForm((prev) => ({ ...prev, item_name: event.target.value }))
              }
              disabled={loadMutation.isPending}
              placeholder="e.g. Industrial Valve"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="load-quantity"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Quantity
              </label>
              <input
                id="load-quantity"
                name="quantity"
                type="number"
                min={1}
                max={1000000}
                value={loadForm.quantity}
                onChange={(event) =>
                  setLoadForm((prev) => ({ ...prev, quantity: event.target.value }))
                }
                disabled={loadMutation.isPending}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                required
              />
            </div>

            <div>
              <label
                htmlFor="load-location"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Destination Location
              </label>
              <select
                id="load-location"
                name="location_code"
                value={loadForm.location_code}
                onChange={(event) =>
                  setLoadForm((prev) => ({ ...prev, location_code: event.target.value }))
                }
                disabled={loadMutation.isPending}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                required
              >
                {selectedLocationMissingFromFree && (
                  <option value={loadForm.location_code} disabled>
                    {loadForm.location_code} (now occupied)
                  </option>
                )}
                {freeStorageLocations.length === 0 ? (
                  <option value="">No free locations</option>
                ) : (
                  freeStorageLocations.map((loc) => (
                    <option key={loc.code} value={loc.code}>
                      {loc.code}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLoadDialogOpen(false)}
              disabled={loadMutation.isPending}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="confirm-load-btn"
              disabled={loadMutation.isPending || freeStorageLocations.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {loadMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>{loadMutation.isPending ? "Loading..." : "Confirm Load"}</span>
            </button>
          </div>
        </form>
      </Dialog>

      {/* Unload Confirmation Dialog */}
      <Dialog
        open={Boolean(unloadTarget)}
        onClose={() => {
          if (!unloadMutation.isPending) {
            setUnloadTarget(null);
          }
        }}
        title="Confirm Unload"
        maxWidthClass="max-w-md"
      >
        {unloadTarget && (
          <div className="space-y-4">
            {unloadError && (
              <div
                role="alert"
                data-testid="unload-error"
                className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{unloadError}</span>
              </div>
            )}

            <p className="text-sm text-slate-700">
              Unload pallet{" "}
              <span className="font-semibold text-slate-900">
                {unloadTarget.pallet.pallet_number}
              </span>{" "}
              from location{" "}
              <span className="font-semibold text-slate-900">{unloadTarget.locationCode}</span>? The
              shuttle will return it to A1 and remove it from warehouse stock.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUnloadTarget(null)}
                disabled={unloadMutation.isPending}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-unload-btn"
                disabled={unloadMutation.isPending}
                onClick={() =>
                  unloadMutation.mutate({
                    location_code: unloadTarget.locationCode,
                    expected_pallet_id: unloadTarget.pallet.id,
                  })
                }
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {unloadMutation.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>{unloadMutation.isPending ? "Unloading..." : "Confirm Unload"}</span>
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
