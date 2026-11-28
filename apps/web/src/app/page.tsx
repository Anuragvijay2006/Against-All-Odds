"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  Camera,
  CheckCircle2,
  FileText,
  Globe,
  MapPin,
  Mic,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import {
  ComplaintItem,
  I18nBundle,
  LanguageMeta,
  PredictiveAlert,
  UserPublic,
  Ward,
  fetchComplaints,
  fetchLanguageBundle,
  fetchLanguages,
  fetchPredictiveAlerts,
  fetchWards,
  loginDemo,
  updateLanguagePref,
} from "@/lib/api";

const DEMO_ACCOUNTS = [
  {
    label: "Citizen (Hindi)",
    email: "citizen@cvi.in",
    pass: "citizen123",
    badge: "Citizen",
  },
  {
    label: "Citizen (Rajasthani)",
    email: "meera@cvi.in",
    pass: "citizen123",
    badge: "Citizen",
  },
  {
    label: "Authority (JMC Engineer)",
    email: "officer@cvi.in",
    pass: "authority123",
    badge: "Authority",
  },
];

export default function HomePage() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<UserPublic | null>(null);
  const [languages, setLanguages] = useState<LanguageMeta[]>([]);
  const [langCode, setLangCode] = useState<string>("hi");
  const [bundle, setBundle] = useState<I18nBundle | null>(null);
  const [wards, setWards] = useState<Ward[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [alerts, setAlerts] = useState<PredictiveAlert[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [activeTile, setActiveTile] = useState<string>("voice_assistant");

  useEffect(() => {
    async function bootstrap() {
      try {
        const [langsRes, wardsRes, alertsRes] = await Promise.all([
          fetchLanguages(),
          fetchWards(),
          fetchPredictiveAlerts(),
        ]);
        setLanguages(langsRes.languages);
        setWards(wardsRes.wards);
        setAlerts(alertsRes.alerts);

        const auth = await loginDemo("citizen@cvi.in", "citizen123");
        setToken(auth.access_token);
        setUser(auth.user);
        setLangCode(auth.user.preferred_language);
      } catch (err) {
        setApiError(
          err instanceof Error
            ? `Start the FastAPI server on port 8000 (${err.message})`
            : "Backend unavailable"
        );
      }
    }
    bootstrap();
  }, []);

  useEffect(() => {
    fetchLanguageBundle(langCode)
      .then(setBundle)
      .catch(() => {
        /* handled by bootstrap error banner */
      });
  }, [langCode]);

  useEffect(() => {
    if (!token) return;
    fetchComplaints(token)
      .then((res) => setComplaints(res.complaints))
      .catch(() => {
        /* handled by error banner */
      });
  }, [token]);

  async function handleDemoSwitch(email: string, pass: string) {
    setApiError(null);
    try {
      const auth = await loginDemo(email, pass);
      setToken(auth.access_token);
      setUser(auth.user);
      setLangCode(auth.user.preferred_language);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Login failed");
    }
  }

  async function handleLanguageChange(nextCode: string) {
    setLangCode(nextCode);
    if (token) {
      try {
        const updated = await updateLanguagePref(token, nextCode);
        setUser(updated);
      } catch {
        // Keep local language selection even if offline
      }
    }
  }

  const homeStrings = bundle?.strings.home;
  const voiceStrings = bundle?.strings.voice_flow;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 pb-20">
      {/* Top Bar */}
      <header className="flex flex-col gap-4 rounded-2xl bg-slate-900 p-5 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-teal-300 text-xs font-semibold uppercase tracking-wider">
            <ShieldCheck className="h-4 w-4" />
            Phase 0 Foundation • Jaipur Pilot Seed
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            {bundle?.strings.app_title || "Civic Voice Intelligence"}
          </h1>
          <p className="text-sm text-slate-300">
            Role-based access, multilingual voice prompts, and ward seed data ready.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {DEMO_ACCOUNTS.map((acct) => {
            const isActive = user?.email === acct.email;
            return (
              <button
                key={acct.email}
                onClick={() => handleDemoSwitch(acct.email, acct.pass)}
                className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  isActive
                    ? "bg-teal-500 text-slate-950"
                    : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                {acct.label}
              </button>
            );
          })}
        </div>
      </header>

      {apiError && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Backend Note:</strong> {apiError}
        </div>
      )}

      {/* Active User & Language Bar */}
      <section className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <UserCheck className="h-4 w-4 text-teal-600" />
              {user ? user.full_name : "Loading profile..."}
            </div>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold uppercase text-teal-700">
              {user?.role || "guest"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Ward: {user?.ward_id || "—"}
            {user?.department ? ` • Dept: ${user.department}` : ""}
          </p>
          {user?.role === "citizen" && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
              <Award className="h-3.5 w-3.5" />
              {user.reward_points} Civic Points
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <label
            htmlFor="language-select"
            className="flex items-center gap-2 text-sm font-semibold text-slate-800"
          >
            <Globe className="h-4 w-4 text-teal-600" />
            {homeStrings?.language_settings || "Language Settings"}
          </label>
          <select
            id="language-select"
            value={langCode}
            onChange={(e) => handleLanguageChange(e.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
          >
            {languages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.native_name} ({lang.name})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Citizen Home Screen 5 Core Actions */}
      <section className="mt-6">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
          Mobile-First Home Actions
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            {
              key: "voice_assistant",
              label: homeStrings?.voice_assistant || "AI Voice Assistant",
              icon: Mic,
              accent: "bg-teal-600 text-white",
            },
            {
              key: "problem_scanner",
              label: homeStrings?.problem_scanner || "Problem Scanner",
              icon: Camera,
              accent: "bg-indigo-600 text-white",
            },
            {
              key: "civic_map",
              label: homeStrings?.civic_map || "Interactive Civic Map",
              icon: MapPin,
              accent: "bg-sky-600 text-white",
            },
            {
              key: "my_complaints",
              label: homeStrings?.my_complaints || "My Complaints",
              icon: FileText,
              accent: "bg-emerald-600 text-white",
            },
            {
              key: "language_settings",
              label: homeStrings?.language_settings || "Language Settings",
              icon: Globe,
              accent: "bg-slate-800 text-white",
            },
          ].map((tile) => {
            const Icon = tile.icon;
            const selected = activeTile === tile.key;
            return (
              <button
                key={tile.key}
                onClick={() => setActiveTile(tile.key)}
                className={`flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition ${
                  selected
                    ? "border-teal-600 bg-teal-50/70 shadow-sm"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <span className={`rounded-xl p-2 ${tile.accent}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="text-sm font-semibold text-slate-900">
                  {tile.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Multilingual Voice Prompt Preview */}
      {voiceStrings && (
        <section className="mt-6 rounded-2xl border border-teal-200 bg-teal-50/60 p-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-teal-800">
            Voice Flow Script Preview ({bundle?.language.native_name})
          </h2>
          <ol className="mt-3 space-y-2 text-sm text-slate-800">
            <li>
              <strong>1. Welcome &amp; Scan:</strong> {voiceStrings.welcome_scan}
            </li>
            <li>
              <strong>2. Describe:</strong> {voiceStrings.describe_problem}
            </li>
            <li>
              <strong>3. Ready to Submit:</strong> {voiceStrings.ready_to_submit}
            </li>
            <li>
              <strong>4. Urgent Safety Prefix:</strong>{" "}
              {voiceStrings.safety_urgent_prefix}
            </li>
          </ol>
        </section>
      )}

      {/* Predictive Alerts + Seeded Wards */}
      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-600">
            <AlertTriangle className="h-4 w-4 text-rose-600" />
            Seeded Predictive Alerts (Red / Orange / Green)
          </h2>
          <div className="mt-3 space-y-3">
            {alerts.map((alert) => {
              const badgeColor =
                alert.risk_level === "red"
                  ? "bg-rose-100 text-rose-800"
                  : alert.risk_level === "orange"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800";
              return (
                <div
                  key={alert.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {alert.predicted_issue}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold uppercase ${badgeColor}`}
                    >
                      {alert.risk_level}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {alert.ward_id} • {alert.weather_trigger}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-600">
            <CheckCircle2 className="h-4 w-4 text-teal-600" />
            Seeded Indian Wards ({wards.length})
          </h2>
          <div className="mt-3 space-y-2">
            {wards.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
              >
                <div>
                  <div className="font-semibold text-slate-900">{w.name}</div>
                  <div className="text-xs text-slate-500">
                    {w.city}, {w.state} • Pop {w.population.toLocaleString()}
                  </div>
                </div>
                <span className="font-mono text-xs text-slate-500">
                  {w.center_lat.toFixed(3)}, {w.center_lng.toFixed(3)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Role-Based Privacy Demonstration */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
            Role-Aware Seeded Complaints ({complaints.length})
          </h2>
          <span className="text-xs text-slate-500">
            {user?.role === "authority"
              ? "Authority View: Exact GPS + English Translation"
              : "Citizen View: Approximate GPS on others' reports, exact on yours"}
          </span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {complaints.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-slate-200 p-3.5 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-teal-700">
                  {c.id}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                  {bundle?.strings.statuses[c.status] || c.status}
                </span>
              </div>
              <p className="mt-1.5 font-medium text-slate-900">
                {c.regional_complaint_text}
              </p>
              {c.english_translation && (
                <p className="mt-1 text-xs italic text-slate-600">
                  EN: {c.english_translation}
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">
                <span>
                  GPS: {c.lat.toFixed(4)}, {c.lng.toFixed(4)}
                  {c.location_precision ? ` (${c.location_precision})` : ""}
                </span>
                <span>• {c.landmarks_text}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
