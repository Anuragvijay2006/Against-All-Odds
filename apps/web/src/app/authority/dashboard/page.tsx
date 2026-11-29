"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  Camera,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Upload,
} from "lucide-react";
import {
  AuthorityDashboardResponse,
  AuthorityWorkflowItem,
  UserPublic,
  fetchAuthorityDashboard,
  loginDemo,
  updateComplaintWorkflowStatus,
} from "@/lib/api";

const DEMO_ACCOUNTS = [
  { label: "Authority (JMC Engineer)", email: "officer@cvi.in", pass: "authority123" },
  { label: "Citizen (Hindi)", email: "citizen@cvi.in", pass: "citizen123" },
];

const SAMPLE_RESOLUTION_PHOTO =
  "data:image/jpeg;base64,CVI_JMC_AFTER_REPAIR_VERIFIED_RESOLUTION_PROOF_SAMPLE_2026";

export default function AuthorityDashboardPage() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<UserPublic | null>(null);
  const [dashboard, setDashboard] = useState<AuthorityDashboardResponse | null>(null);

  const [wardFilter, setWardFilter] = useState<string>("ALL");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Per-complaint workflow editor state
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [deptById, setDeptById] = useState<Record<string, string>>({});
  const [photosById, setPhotosById] = useState<Record<string, string>>({});

  const loadDashboard = useCallback(
    async (activeToken: string, wardId: string, dept: string, status: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAuthorityDashboard(activeToken, {
          wardId,
          department: dept,
          status,
        });
        setDashboard(res);
      } catch (err) {
        setDashboard(null);
        setErrorMsg(err instanceof Error ? err.message : "Failed to load authority dashboard.");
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
        await loadDashboard(auth.access_token, "ALL", "ALL", "ALL");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Backend unavailable on port 8000.");
        setLoading(false);
      }
    }
    init();
  }, [loadDashboard]);

  async function handleRoleSwitch(email: string, pass: string) {
    setNotice(null);
    try {
      const auth = await loginDemo(email, pass);
      setToken(auth.access_token);
      setUser(auth.user);
      await loadDashboard(auth.access_token, wardFilter, deptFilter, statusFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Role switch failed.");
    }
  }

  async function handleTransition(item: AuthorityWorkflowItem, nextStatus: string) {
    if (!token) return;
    const resolutionPhoto = photosById[item.id];
    if (nextStatus === "Resolved" && !item.has_resolution_photo && !resolutionPhoto) {
      setErrorMsg(
        `Upload or attach an after-repair resolution photo for ${item.id} before marking it Resolved.`
      );
      return;
    }

    setBusyId(item.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await updateComplaintWorkflowStatus(token, item.id, {
        new_status: nextStatus,
        assigned_department: deptById[item.id] || item.assigned_department || undefined,
        note: notesById[item.id] || undefined,
        resolution_photo_data_url: resolutionPhoto || undefined,
        sync_cluster: true,
      });
      const clusterMsg =
        res.synced_cluster_ids.length > 0
          ? ` • Synced clustered IDs: ${res.synced_cluster_ids.join(", ")}`
          : "";
      const ptsMsg =
        res.citizen_points_awarded > 0
          ? ` • +${res.citizen_points_awarded} citizen points awarded`
          : "";
      setNotice(
        `${res.complaint_id}: ${res.old_status} → ${res.new_status}${ptsMsg}${clusterMsg}`
      );
      setNotesById((prev) => ({ ...prev, [item.id]: "" }));
      setPhotosById((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      await loadDashboard(token, wardFilter, deptFilter, statusFilter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Workflow update failed.");
    } finally {
      setBusyId(null);
    }
  }

  function handleFilePhoto(complaintId: string, file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotosById((prev) => ({ ...prev, [complaintId]: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  const maxCategoryCount = Math.max(
    1,
    ...(dashboard?.analytics.by_category.map((c) => c.total) || [1])
  );
  const maxTrendCount = Math.max(
    1,
    ...(dashboard?.analytics.trend_series.map((t) => Math.max(t.submitted, t.resolved)) || [1])
  );

  const statusPillClass = (statusVal: string) => {
    if (statusVal === "Resolved") return "bg-emerald-100 text-emerald-800";
    if (statusVal === "In Progress") return "bg-indigo-100 text-indigo-800";
    if (statusVal === "Assigned") return "bg-sky-100 text-sky-800";
    if (statusVal === "Under Review") return "bg-amber-100 text-amber-900";
    if (statusVal === "Reopened") return "bg-rose-100 text-rose-800";
    return "bg-slate-100 text-slate-800";
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      <header className="border-b border-slate-800 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-300">
              <ShieldCheck className="h-4 w-4" />
              Phase 5 • Authority Dashboard, Visual Analytics &amp; Resolution Workflow
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight">
              JMC Operations &amp; Resolution Dashboard
            </h1>
            <p className="text-xs text-slate-300">
              Signed in as {user?.full_name || "..."} ({user?.role || "guest"})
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
              href="/authority"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <Layers className="h-3.5 w-3.5" />
              Triage
            </Link>
            <Link
              href="/authority/predictions"
              className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              Calls &amp; Predictions
            </Link>
            <Link
              href="/authority/map"
              className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <MapPin className="h-3.5 w-3.5" />
              GIS Map
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Citizen
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-950">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded-lg px-2 py-0.5 text-emerald-700 hover:bg-emerald-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
            <div className="flex items-center gap-2 font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Dashboard Notice</span>
            </div>
            <p className="mt-1">{errorMsg}</p>
          </div>
        )}

        {dashboard && (
          <>
            {/* Executive KPI Strip */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="text-[11px] font-bold uppercase text-slate-500">Total Reports</div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {dashboard.kpis.total_complaints}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-amber-800">Open Backlog</div>
                <div className="mt-1 text-2xl font-bold text-amber-950">
                  {dashboard.kpis.open_complaints}
                </div>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-emerald-700">
                  Resolution Rate
                </div>
                <div className="mt-1 text-2xl font-bold text-emerald-950">
                  {dashboard.kpis.resolution_rate}%
                </div>
              </div>
              <div className="rounded-2xl border border-sky-200 bg-sky-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-sky-700">Avg Resolution</div>
                <div className="mt-1 text-2xl font-bold text-sky-950">
                  {dashboard.kpis.avg_resolution_hours}h
                </div>
              </div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-rose-700">SLA Breaches</div>
                <div className="mt-1 text-2xl font-bold text-rose-950">
                  {dashboard.kpis.sla_breach_count}
                </div>
              </div>
              <div className="rounded-2xl border border-teal-200 bg-teal-50 p-3.5">
                <div className="text-[11px] font-bold uppercase text-teal-700">
                  Resolution Photos
                </div>
                <div className="mt-1 text-2xl font-bold text-teal-950">
                  {dashboard.kpis.resolution_photos_count}
                </div>
              </div>
            </section>

            {/* Visual Analytics Charts */}
            <section className="grid gap-5 lg:grid-cols-2">
              {/* Status Pipeline Funnel */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
                  <BarChart3 className="h-4 w-4 text-teal-600" />
                  Submitted → Resolved Pipeline Funnel
                </h2>
                <div className="space-y-2.5">
                  {dashboard.analytics.by_status.map((row) => {
                    const pct = Math.round(
                      (row.count / Math.max(1, dashboard.kpis.total_complaints)) * 100
                    );
                    return (
                      <div key={row.status} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between font-semibold text-slate-700">
                          <span>{row.status}</span>
                          <span>
                            {row.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              row.status === "Resolved"
                                ? "bg-emerald-500"
                                : row.status === "In Progress"
                                ? "bg-indigo-500"
                                : row.status === "Assigned"
                                ? "bg-sky-500"
                                : row.status === "Reopened"
                                ? "bg-rose-500"
                                : "bg-amber-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 7-Day Submitted vs Resolved Trend */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
                    <TrendingUp className="h-4 w-4 text-indigo-600" />
                    7-Day Submission vs Resolution Trend
                  </h2>
                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1 text-sky-700">
                      <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
                      Submitted
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                      Resolved
                    </span>
                  </div>
                </div>
                <div className="grid h-44 grid-cols-7 items-end gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 pb-2 pt-4">
                  {dashboard.analytics.trend_series.map((day) => {
                    const subH = Math.max(
                      day.submitted > 0 ? 12 : 3,
                      Math.round((day.submitted / maxTrendCount) * 100)
                    );
                    const resH = Math.max(
                      day.resolved > 0 ? 12 : 3,
                      Math.round((day.resolved / maxTrendCount) * 100)
                    );
                    return (
                      <div key={day.date} className="flex h-full flex-col items-center justify-end gap-1">
                        <div className="flex h-28 items-end gap-1">
                          <div
                            title={`Submitted: ${day.submitted}`}
                            className="w-3 rounded-t bg-sky-500 transition-all"
                            style={{ height: `${subH}%` }}
                          />
                          <div
                            title={`Resolved: ${day.resolved}`}
                            className="w-3 rounded-t bg-emerald-500 transition-all"
                            style={{ height: `${resH}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-semibold text-slate-600">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Category Resolution Progress */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                  Category Volume &amp; Resolution
                </h2>
                <div className="space-y-2.5">
                  {dashboard.analytics.by_category.map((cat) => {
                    const totalPct = Math.round((cat.total / maxCategoryCount) * 100);
                    const resPct = Math.round((cat.resolved / maxCategoryCount) * 100);
                    return (
                      <div key={cat.category} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between font-semibold text-slate-800">
                          <span>{cat.category}</span>
                          <span className="text-slate-600">
                            {cat.resolved}/{cat.total} resolved
                          </span>
                        </div>
                        <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-slate-300"
                            style={{ width: `${totalPct}%` }}
                          />
                          <div
                            className="absolute inset-y-0 left-0 rounded-full bg-teal-600"
                            style={{ width: `${resPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Ward & Department Performance */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                  Ward R/O/G &amp; Department Workload
                </h2>
                <div className="space-y-2 text-xs">
                  {dashboard.analytics.by_ward.map((w) => (
                    <div
                      key={w.ward_id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                    >
                      <div>
                        <span className="font-bold text-slate-900">{w.ward_name}</span>
                        <div className="text-[11px] text-slate-500">
                          {w.open} open • {w.resolved} resolved ({w.resolution_rate}%)
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          w.density_level === "red"
                            ? "bg-rose-100 text-rose-800"
                            : w.density_level === "orange"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {w.density_level} ({w.density_score})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Filters + Submitted -> Resolved Workflow Queue */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                    Complaint Resolution Workflow ({dashboard.items.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Transition reports from Submitted → Under Review → Assigned → In Progress → Resolved (after-repair photo required).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by ward"
                    value={wardFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setWardFilter(next);
                      loadDashboard(token, next, deptFilter, statusFilter);
                    }}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="ALL">All Wards</option>
                    <option value="WARD-JPR-14">Ward 14 - Johari Bazaar</option>
                    <option value="WARD-JPR-18">Ward 18 - Malviya Nagar</option>
                    <option value="WARD-JPR-22">Ward 22 - Mansarovar</option>
                    <option value="WARD-JPR-09">Ward 09 - MI Road</option>
                  </select>

                  <select
                    aria-label="Filter by department"
                    value={deptFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDeptFilter(next);
                      loadDashboard(token, wardFilter, next, statusFilter);
                    }}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="ALL">All Departments</option>
                    {dashboard.filters.departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStatusFilter(next);
                      loadDashboard(token, wardFilter, deptFilter, next);
                    }}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="ALL">All Statuses</option>
                    {dashboard.filters.statuses.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => loadDashboard(token, wardFilter, deptFilter, statusFilter)}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                    Refresh
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {dashboard.items.map((item) => {
                  const scanPhotos = item.media.filter((m) => m.media_type === "scan_photo");
                  const resPhotos = item.media.filter((m) => m.media_type === "resolution_photo");
                  const stagedPhoto = photosById[item.id];

                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 text-xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-teal-700">
                            {item.id}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-bold ${statusPillClass(
                              item.status
                            )}`}
                          >
                            {item.status}
                          </span>
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 font-semibold text-slate-800">
                            Priority {item.priority_score} • {item.severity}
                          </span>
                          {item.is_sla_breached && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-800">
                              SLA Breached ({item.age_hours}h / {item.sla_hours}h)
                            </span>
                          )}
                          {item.clustered_duplicates_count > 0 && (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-bold text-indigo-800">
                              Cluster Lead (+{item.clustered_duplicates_count} retained)
                            </span>
                          )}
                          {item.parent_cluster_id && (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                              Merged → {item.parent_cluster_id}
                            </span>
                          )}
                        </div>

                        <span className="text-[11px] font-semibold text-slate-500">
                          {item.ward_name}
                        </span>
                      </div>

                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {item.english_translation}
                        </p>
                        <p className="mt-0.5 text-slate-600">{item.regional_complaint_text}</p>
                        <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-500">
                          <span>GPS: {item.lat.toFixed(4)}, {item.lng.toFixed(4)}</span>
                          <span>• {item.landmarks_text}</span>
                          <span>• Dept: {item.assigned_department || "Unassigned"}</span>
                        </div>
                      </div>

                      {/* Before vs After Photos */}
                      {(scanPhotos.length > 0 || resPhotos.length > 0 || stagedPhoto) && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {scanPhotos.length > 0 && (
                            <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                              <div className="mb-1 text-[10px] font-bold uppercase text-slate-500">
                                Before • Citizen Scan (Privacy Blurred)
                              </div>
                              <img
                                src={scanPhotos[0].url}
                                alt={`Before scan for ${item.id}`}
                                className="h-28 w-full rounded-lg bg-slate-900 object-contain"
                              />
                            </div>
                          )}
                          {(resPhotos.length > 0 || stagedPhoto) && (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5">
                              <div className="mb-1 text-[10px] font-bold uppercase text-emerald-700">
                                After • Resolution Proof Photo
                              </div>
                              <img
                                src={stagedPhoto || resPhotos[resPhotos.length - 1].url}
                                alt={`Resolution proof for ${item.id}`}
                                className="h-28 w-full rounded-lg bg-slate-900 object-contain"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {/* Status History */}
                      {item.history.length > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                          <div className="flex items-center gap-1 text-[11px] font-bold text-slate-700">
                            <Clock className="h-3.5 w-3.5" />
                            Audit Trail ({item.history.length})
                          </div>
                          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                            {item.history.slice(-3).map((h) => (
                              <li key={h.id}>
                                <strong>{h.new_status}</strong> — {h.note}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Transition Controls */}
                      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                        <div className="grid gap-2 sm:grid-cols-3">
                          <select
                            aria-label={`Assign department for ${item.id}`}
                            value={deptById[item.id] ?? item.assigned_department ?? "Roads & Drainage"}
                            onChange={(e) =>
                              setDeptById((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                          >
                            {dashboard.filters.departments.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>

                          <input
                            type="text"
                            placeholder="Officer work order / resolution note..."
                            value={notesById[item.id] || ""}
                            onChange={(e) =>
                              setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs sm:col-span-2"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800 hover:bg-slate-100">
                              <Upload className="h-3.5 w-3.5" />
                              Upload Resolution Photo
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleFilePhoto(item.id, e.target.files?.[0])}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setPhotosById((prev) => ({
                                  ...prev,
                                  [item.id]: SAMPLE_RESOLUTION_PHOTO,
                                }))
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 font-semibold text-teal-900 hover:bg-teal-100"
                            >
                              <Camera className="h-3.5 w-3.5" />
                              {stagedPhoto ? "Sample Proof Attached" : "Attach Sample Proof"}
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.allowed_next_statuses.map((nextSt) => (
                              <button
                                key={nextSt}
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleTransition(item, nextSt)}
                                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold text-white disabled:opacity-50 ${
                                  nextSt === "Resolved"
                                    ? "bg-emerald-600 hover:bg-emerald-700"
                                    : nextSt === "Reopened"
                                    ? "bg-rose-600 hover:bg-rose-700"
                                    : "bg-slate-900 hover:bg-slate-800"
                                }`}
                              >
                                {nextSt === "Resolved" && (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                {nextSt === "Resolved" ? "Resolve with Photo" : `Mark ${nextSt}`}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
