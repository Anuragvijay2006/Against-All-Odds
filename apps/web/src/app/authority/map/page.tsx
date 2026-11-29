"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  Flame,
  GitMerge,
  Layers,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import {
  MapLayersResponse,
  MapPinItem,
  UserPublic,
  fetchMapLayers,
  loginDemo,
} from "@/lib/api";

const InteractiveCivicMap = dynamic(
  () =>
    import("@/components/InteractiveCivicMap").then((m) => m.InteractiveCivicMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[460px] items-center justify-center rounded-2xl border border-slate-300 bg-slate-900 text-xs font-semibold text-slate-300">
        Loading Authority Live GIS Map...
      </div>
    ),
  }
);

const DEMO_ACCOUNTS = [
  { label: "Authority (JMC Engineer)", email: "officer@cvi.in", pass: "authority123" },
  { label: "Citizen (Hindi)", email: "citizen@cvi.in", pass: "citizen123" },
];

export default function AuthorityMapPage() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<UserPublic | null>(null);
  const [layers, setLayers] = useState<MapLayersResponse | null>(null);
  const [wardFilter, setWardFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [selectedPin, setSelectedPin] = useState<MapPinItem | null>(null);

  const [showExactPins, setShowExactPins] = useState<boolean>(true);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(true);
  const [showClusters, setShowClusters] = useState<boolean>(true);
  const [showAssets, setShowAssets] = useState<boolean>(true);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLayers = useCallback(
    async (activeToken: string, wardId: string, category: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchMapLayers(activeToken, { wardId, category });
        setLayers(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to load map layers.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    async function init() {
      try {
        const auth = await loginDemo("officer@cvi.in", "authority123");
        setToken(auth.access_token);
        setUser(auth.user);
        await loadLayers(auth.access_token, "ALL", "ALL");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Backend unavailable on port 8000.");
        setLoading(false);
      }
    }
    init();
  }, [loadLayers]);

  async function handleRoleSwitch(email: string, pass: string) {
    setSelectedPin(null);
    try {
      const auth = await loginDemo(email, pass);
      setToken(auth.access_token);
      setUser(auth.user);
      await loadLayers(auth.access_token, wardFilter, categoryFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Role switch failed.");
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      <header className="border-b border-slate-800 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-300">
              <ShieldCheck className="h-4 w-4" />
              Phase 4 • Authority Exact GPS, Heatmap &amp; Duplicate Clusters Map
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight">
              JMC Live Infrastructure &amp; Cluster Map
            </h1>
            <p className="text-xs text-slate-300">
              Signed in as {user?.full_name || "..."} ({user?.role || "guest"})
              {layers ? ` • Mode: ${layers.mode.toUpperCase()}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                onClick={() => handleRoleSwitch(acct.email, acct.pass)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  user?.email === acct.email
                    ? "bg-teal-500 text-slate-950"
                    : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                {acct.label}
              </button>
            ))}
            <Link
              href="/authority/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Dashboard &amp; Analytics
            </Link>
            <Link
              href="/authority/predictions"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              Calls &amp; Predictions
            </Link>
            <Link
              href="/authority"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Triage Workbench
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        {errorMsg && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
            <strong>Error:</strong> {errorMsg}
          </div>
        )}

        {layers && layers.mode !== "authority" && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="flex items-center gap-2 font-bold">
              <ShieldAlert className="h-4 w-4" />
              <span>Privacy Guard Active ({layers.mode.toUpperCase()} mode)</span>
            </div>
            <p className="mt-1">{layers.privacy_policy}</p>
          </div>
        )}

        {/* Layer Controls + Filters */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter ward"
              value={wardFilter}
              onChange={(e) => {
                const next = e.target.value;
                setWardFilter(next);
                if (token) loadLayers(token, next, categoryFilter);
              }}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="ALL">All Jaipur Wards</option>
              <option value="WARD-JPR-14">Ward 14 - Johari Bazaar</option>
              <option value="WARD-JPR-18">Ward 18 - Malviya Nagar</option>
              <option value="WARD-JPR-22">Ward 22 - Mansarovar</option>
              <option value="WARD-JPR-09">Ward 09 - MI Road</option>
            </select>

            <select
              aria-label="Filter category"
              value={categoryFilter}
              onChange={(e) => {
                const next = e.target.value;
                setCategoryFilter(next);
                if (token) loadLayers(token, wardFilter, next);
              }}
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="ALL">All Categories</option>
              <option value="damaged_road">Damaged Road</option>
              <option value="drainage">Drainage</option>
              <option value="garbage">Garbage</option>
              <option value="water_leak">Water Leak</option>
              <option value="broken_streetlight">Broken Streetlight</option>
              <option value="infrastructure_damage">Infrastructure Damage</option>
            </select>

            <button
              type="button"
              onClick={() => token && loadLayers(token, wardFilter, categoryFilter)}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowExactPins((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-semibold ${
                showExactPins
                  ? "bg-teal-600 text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              Exact Pins ({layers?.pins.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setShowHeatmap((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-semibold ${
                showHeatmap
                  ? "bg-rose-600 text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Heatmap ({layers?.heatmap_points.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setShowClusters((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-semibold ${
                showClusters
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              <GitMerge className="h-3.5 w-3.5" />
              Clusters ({layers?.clusters.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setShowAssets((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-semibold ${
                showAssets
                  ? "bg-sky-600 text-white"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              Infra Assets ({layers?.assets.length ?? 0})
            </button>
          </div>
        </section>

        {/* Interactive Leaflet Map */}
        {layers && (
          <InteractiveCivicMap
            mode={layers.mode}
            wards={layers.density.wards}
            pins={layers.pins}
            clusters={layers.clusters}
            heatmapPoints={layers.heatmap_points}
            assets={layers.assets}
            showExactPins={showExactPins}
            showHeatmap={showHeatmap}
            showClusters={showClusters}
            showAssets={showAssets}
            onPinSelect={setSelectedPin}
            heightClassName="h-[460px]"
          />
        )}

        {/* Selected Complaint Inspector + Cluster Overview */}
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
              <MapPin className="h-4 w-4 text-teal-600" />
              Selected Pin Inspector
            </h2>
            {selectedPin ? (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-teal-700">
                    {selectedPin.id}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800">
                    {selectedPin.location_precision} GPS • {selectedPin.status}
                  </span>
                </div>
                {selectedPin.english_translation && (
                  <p className="font-semibold text-slate-900">
                    EN: {selectedPin.english_translation}
                  </p>
                )}
                <p className="text-slate-700">{selectedPin.regional_complaint_text}</p>
                <div className="flex flex-wrap gap-2 text-[11px] text-slate-500">
                  <span>{selectedPin.ward_id}</span>
                  <span>• {selectedPin.category}</span>
                  <span>
                    • {selectedPin.lat.toFixed(5)}, {selectedPin.lng.toFixed(5)}
                  </span>
                  {selectedPin.authenticity_score !== undefined && (
                    <span>
                      • Authenticity {Math.round(selectedPin.authenticity_score * 100)}%
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Click any marker or privacy zone on the map to inspect its coordinates, status, and translation.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
              <Layers className="h-4 w-4 text-indigo-600" />
              Duplicate Clusters on Map ({layers?.clusters.length ?? 0})
            </h2>
            {layers?.clusters.length ? (
              <div className="space-y-2">
                {layers.clusters.map((cl) => (
                  <div
                    key={cl.primary_complaint_id}
                    className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold text-indigo-950">
                      <span className="font-mono">
                        Lead {cl.primary_complaint_id} ({cl.cluster_size}x)
                      </span>
                      <span>Priority {cl.priority_score}</span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-700">
                      Retained IDs: {cl.retained_ids.join(", ")}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                {layers?.mode === "citizen"
                  ? "Cluster and exact heatmap layers are hidden in Citizen privacy mode."
                  : "No merged clusters in the selected filter."}
              </p>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
