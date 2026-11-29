"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CloudRain,
  Layers,
  MapPin,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
} from "lucide-react";
import {
  AuthorityFeedbackCallsResponse,
  PredictiveEngineResponse,
  UserPublic,
  fetchAuthorityFeedbackCalls,
  fetchAuthorityPredictions,
  loginDemo,
  respondFeedbackCall,
  runPredictiveFailureEngine,
  triggerFeedbackCall,
} from "@/lib/api";

const DEMO_ACCOUNTS = [
  { label: "Authority (JMC Engineer)", email: "officer@cvi.in", pass: "authority123" },
  { label: "Citizen (Hindi)", email: "citizen@cvi.in", pass: "citizen123" },
];

export default function AuthorityPredictionsPage() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<UserPublic | null>(null);
  const [predictions, setPredictions] = useState<PredictiveEngineResponse | null>(null);
  const [callsData, setCallsData] = useState<AuthorityFeedbackCallsResponse | null>(null);

  const [season, setSeason] = useState<string>("monsoon");
  const [rainfallMm, setRainfallMm] = useState<string>("52");
  const [tempC, setTempC] = useState<string>("29");

  const [loading, setLoading] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async (activeToken: string, activeSeason: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [predRes, callsRes] = await Promise.all([
        fetchAuthorityPredictions(activeToken, activeSeason),
        fetchAuthorityFeedbackCalls(activeToken),
      ]);
      setPredictions(predRes);
      setCallsData(callsRes);
    } catch (err) {
      setPredictions(null);
      setCallsData(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to load Phase 6 console.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const auth = await loginDemo("officer@cvi.in", "authority123");
        setToken(auth.access_token);
        setUser(auth.user);
        await loadAll(auth.access_token, "monsoon");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Backend unavailable on port 8000.");
        setLoading(false);
      }
    }
    init();
  }, [loadAll]);

  async function handleRoleSwitch(email: string, pass: string) {
    setNotice(null);
    try {
      const auth = await loginDemo(email, pass);
      setToken(auth.access_token);
      setUser(auth.user);
      await loadAll(auth.access_token, season);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Role switch failed.");
    }
  }

  async function handleRunPredictor() {
    if (!token) return;
    setBusyKey("predictor");
    setErrorMsg(null);
    setNotice(null);
    try {
      const rainVal = rainfallMm.trim() ? Number(rainfallMm) : null;
      const tempVal = tempC.trim() ? Number(tempC) : null;
      const res = await runPredictiveFailureEngine(token, {
        season,
        rainfall_mm_override: Number.isFinite(rainVal) ? rainVal : null,
        temp_c_override: Number.isFinite(tempVal) ? tempVal : null,
        persist: true,
      });
      setPredictions(res);
      setNotice(
        `Predictive engine persisted ${res.forecasts.length} ward alerts (${res.summary.red_alerts} Red, ${res.summary.orange_alerts} Orange, ${res.summary.green_alerts} Green).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Prediction run failed.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTriggerCall(complaintId: string) {
    if (!token) return;
    setBusyKey(complaintId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await triggerFeedbackCall(token, complaintId);
      setNotice(
        `Queued verification call for ${res.call.complaint_id} in language '${res.call.language_code}'.`
      );
      await loadAll(token, season);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Trigger call failed.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSimulateCallReply(callId: string, satisfied: boolean) {
    if (!token) return;
    setBusyKey(callId);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await respondFeedbackCall(token, callId, {
        satisfied,
        rating: satisfied ? 5 : 1,
        dtmf_or_voice_reply: satisfied ? "1 (Confirmed Fixed)" : "2 (Issue Persists - Reopen)",
      });
      setNotice(
        res.auto_reopened
          ? `Call response recorded: ${res.call.complaint_id} automatically REOPENED (+priority escalated).`
          : `Call response recorded: ${res.call.complaint_id} verified fixed (+${res.citizen_points_awarded} citizen pts).`
      );
      await loadAll(token, season);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Feedback response failed.");
    } finally {
      setBusyKey(null);
    }
  }

  function speakPrompt(text: string, locale: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = locale;
    window.speechSynthesis.speak(u);
  }

  function applySeasonPreset(nextSeason: string) {
    setSeason(nextSeason);
    if (nextSeason === "monsoon") {
      setRainfallMm("52");
      setTempC("29");
    } else if (nextSeason === "pre_monsoon") {
      setRainfallMm("18");
      setTempC("37");
    } else if (nextSeason === "summer_heat") {
      setRainfallMm("0");
      setTempC("44.5");
    } else if (nextSeason === "winter_fog") {
      setRainfallMm("2");
      setTempC("11");
    } else {
      setRainfallMm("");
      setTempC("");
    }
  }

  const riskBadgeClass = (level: "red" | "orange" | "green") => {
    if (level === "red") return "bg-rose-100 text-rose-800 border-rose-300";
    if (level === "orange") return "bg-amber-100 text-amber-800 border-amber-300";
    return "bg-emerald-100 text-emerald-800 border-emerald-300";
  };

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      <header className="border-b border-slate-800 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-300">
              <ShieldCheck className="h-4 w-4" />
              Phase 6 • Automated Resolution-Feedback Calls &amp; Predictive Failure Engine
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight">
              Predictive Risk &amp; Citizen Feedback Automation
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
              href="/authority/dashboard"
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Dashboard
            </Link>
            <Link
              href="/authority"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <Layers className="h-3.5 w-3.5" />
              Triage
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
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-300 bg-teal-50 px-4 py-3 text-xs font-semibold text-teal-950">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="rounded-lg px-2 py-0.5 text-teal-700 hover:bg-teal-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
            <div className="flex items-center gap-2 font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Phase 6 Access / Engine Notice</span>
            </div>
            <p className="mt-1">{errorMsg}</p>
          </div>
        )}

        {/* Seasonal / Weather Predictive Failure Engine */}
        {predictions && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
                  <CloudRain className="h-4 w-4 text-sky-600" />
                  Seasonal &amp; Weather Predictive Failure Engine
                </h2>
                <p className="text-xs text-slate-500">
                  {predictions.weather_context.weather_trigger} • Provider:{" "}
                  {predictions.weather_context.provider}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="rounded-full bg-rose-100 px-2.5 py-1 text-rose-800">
                  {predictions.summary.red_alerts} Red
                </span>
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">
                  {predictions.summary.orange_alerts} Orange
                </span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">
                  {predictions.summary.green_alerts} Green
                </span>
              </div>
            </div>

            {/* Scenario Simulator Controls */}
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-4">
              <div>
                <label className="block font-bold text-slate-700">Season Scenario</label>
                <select
                  aria-label="Season scenario"
                  value={season}
                  onChange={(e) => applySeasonPreset(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
                >
                  <option value="auto">Auto (Current Month)</option>
                  <option value="monsoon">Monsoon Heavy Rain</option>
                  <option value="pre_monsoon">Pre-Monsoon Squall</option>
                  <option value="summer_heat">Peak Summer Heatwave</option>
                  <option value="winter_fog">Winter Fog &amp; Dew</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700">Rainfall (mm/24h)</label>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={rainfallMm}
                  onChange={(e) => setRainfallMm(e.target.value)}
                  placeholder="Auto"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700">Temperature (°C)</label>
                <input
                  type="number"
                  min={-5}
                  max={55}
                  step="0.5"
                  value={tempC}
                  onChange={(e) => setTempC(e.target.value)}
                  placeholder="Auto"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={busyKey === "predictor"}
                  onClick={handleRunPredictor}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-teal-300" />
                  Run &amp; Persist Alerts
                </button>
              </div>
            </div>

            {/* Ward Forecasts */}
            <div className="grid gap-4 md:grid-cols-2">
              {predictions.forecasts.map((f) => (
                <article
                  key={f.ward_id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-slate-700">{f.ward_id}</span>
                      <div className="text-sm font-bold text-slate-900">{f.ward_name}</div>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${riskBadgeClass(
                        f.risk_level
                      )}`}
                    >
                      {f.risk_level} • Score {f.risk_score}
                    </span>
                  </div>

                  <div className="font-semibold text-slate-900">{f.predicted_issue}</div>

                  <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1">
                    <div className="flex items-center gap-1 font-bold text-slate-700">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      Causal Failure Chain ({Math.round(f.confidence * 100)}% confidence)
                    </div>
                    <ol className="list-decimal pl-4 space-y-0.5 text-slate-600">
                      {f.failure_chain.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="rounded-xl bg-teal-50 p-2.5 text-teal-950">
                    <strong>Preventive Action:</strong> {f.recommended_preventive_action}
                  </div>

                  <div className="flex flex-wrap gap-2 text-[11px] text-slate-500">
                    <span>Active reports: {f.active_complaint_count}</span>
                    <span>• Lowest asset score: {f.lowest_asset_condition}/100</span>
                    {f.alert_id && <span>• Alert ID: {f.alert_id}</span>}
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Automated Resolution-Feedback Calls */}
        {callsData && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-700">
                  <PhoneCall className="h-4 w-4 text-teal-600" />
                  Automated Resolution-Feedback Calls
                </h2>
                <p className="text-xs text-slate-500">
                  Triggered automatically when complaints move to Resolved; dissatisfied responses auto-reopen the report.
                </p>
              </div>
              <button
                type="button"
                onClick={() => token && loadAll(token, season)}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="font-bold uppercase text-slate-500">Total Calls</div>
                <div className="mt-1 text-xl font-bold text-slate-900">
                  {callsData.kpis.total_calls}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <div className="font-bold uppercase text-amber-800">Queued</div>
                <div className="mt-1 text-xl font-bold text-amber-950">
                  {callsData.kpis.queued_calls}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="font-bold uppercase text-emerald-700">Completed</div>
                <div className="mt-1 text-xl font-bold text-emerald-950">
                  {callsData.kpis.completed_calls}
                </div>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                <div className="font-bold uppercase text-rose-700">Auto-Reopened</div>
                <div className="mt-1 text-xl font-bold text-rose-950">
                  {callsData.kpis.reopened_count}
                </div>
              </div>
              <div className="rounded-xl border border-teal-200 bg-teal-50 p-3">
                <div className="font-bold uppercase text-teal-700">Satisfaction</div>
                <div className="mt-1 text-xl font-bold text-teal-950">
                  {callsData.kpis.satisfaction_rate}%
                </div>
              </div>
            </div>

            {callsData.resolved_without_call_ids.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
                <span className="font-bold text-amber-950">
                  Resolved without call yet:
                </span>
                {callsData.resolved_without_call_ids.map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    disabled={busyKey === cid}
                    onClick={() => handleTriggerCall(cid)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                  >
                    <PhoneCall className="h-3 w-3" />
                    Trigger Call for {cid}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-3">
              {callsData.calls.map((call) => (
                <article
                  key={call.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-teal-700">
                        {call.complaint_id}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-bold uppercase ${
                          call.call_status === "completed"
                            ? "bg-emerald-100 text-emerald-800"
                            : call.call_status === "reopened_by_citizen"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {call.call_status.replace(/_/g, " ")}
                      </span>
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 font-semibold text-slate-700">
                        {call.language_code} • {call.call_provider}
                      </span>
                      {call.complaint_status && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">
                          Ticket: {call.complaint_status}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => speakPrompt(call.prompt_script, call.speech_locale)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-teal-600" />
                      Play IVR Audio
                    </button>
                  </div>

                  <p className="rounded-xl border border-slate-200 bg-white p-3 text-slate-800 leading-relaxed">
                    {call.prompt_script}
                  </p>

                  {call.dtmf_or_voice_reply && (
                    <div className="text-[11px] font-semibold text-slate-600">
                      Citizen Reply: {call.dtmf_or_voice_reply}
                      {call.rating ? ` • Rating ${call.rating}/5` : ""}
                    </div>
                  )}

                  {call.call_status === "queued" && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyKey === call.id}
                        onClick={() => handleSimulateCallReply(call.id, true)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Simulate: Press 1 (Confirm Fixed +10 pts)
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === call.id}
                        onClick={() => handleSimulateCallReply(call.id, false)}
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Simulate: Press 2 (Not Fixed → Auto-Reopen)
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
