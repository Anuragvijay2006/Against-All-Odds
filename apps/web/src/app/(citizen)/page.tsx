"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Award,
  Camera,
  ChevronRight,
  FileText,
  Globe,
  MapPin,
  Mic,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { DEMO_ACCOUNTS, useCitizen } from "@/lib/citizenContext";

export default function CitizenHomePage() {
  const {
    user,
    bundle,
    alerts,
    complaints,
    drafts,
    isOffline,
    isSyncing,
    apiError,
    switchDemoAccount,
    syncNow,
  } = useCitizen();

  const homeStrings = bundle?.strings.home;
  const shellStrings = bundle?.strings.citizen_shell;

  const homeTiles = [
    {
      key: "voice_assistant",
      href: "/voice",
      label: homeStrings?.voice_assistant || "AI Voice Assistant",
      subtitle: "Speak naturally in 6 languages",
      icon: Mic,
      accent: "bg-teal-600 text-white",
      ring: "hover:border-teal-400",
    },
    {
      key: "problem_scanner",
      href: "/scanner",
      label: homeStrings?.problem_scanner || "Problem Scanner",
      subtitle: "Camera scan, photo or manual fallback",
      icon: Camera,
      accent: "bg-indigo-600 text-white",
      ring: "hover:border-indigo-400",
    },
    {
      key: "civic_map",
      href: "/map",
      label: homeStrings?.civic_map || "Interactive Civic Map",
      subtitle: "Jaipur wards, privacy pins & risk zones",
      icon: MapPin,
      accent: "bg-sky-600 text-white",
      ring: "hover:border-sky-400",
    },
    {
      key: "my_complaints",
      href: "/complaints",
      label: homeStrings?.my_complaints || "My Complaints",
      subtitle:
        drafts.length > 0
          ? `${drafts.length} offline draft(s) • ${complaints.length} synced`
          : `${complaints.length} tracked civic reports`,
      icon: FileText,
      accent: "bg-emerald-600 text-white",
      ring: "hover:border-emerald-400",
    },
    {
      key: "language_settings",
      href: "/settings",
      label: homeStrings?.language_settings || "Language Settings",
      subtitle: `${bundle?.language.native_name || "हिन्दी"} • Offline controls`,
      icon: Globe,
      accent: "bg-slate-800 text-white",
      ring: "hover:border-slate-400",
    },
  ];

  const userWardAlert = alerts.find((a) => a.ward_id === user?.ward_id) || alerts[0];

  return (
    <div className="space-y-4">
      {apiError && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-semibold">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>Offline Cache Mode</span>
          </div>
          <p className="mt-1">{apiError}</p>
        </div>
      )}

      {/* 5 Core Citizen Home Screens */}
      <section aria-label="Citizen Home Actions">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Citizen Home (5 Screens)
          </h2>
          {user?.role === "citizen" && (
            <Link
              href="/rewards"
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-200"
            >
              <Award className="h-3.5 w-3.5" />
              {user.reward_points} pts • Rewards
            </Link>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {homeTiles.map((tile, index) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.key}
                href={tile.href}
                className={`group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition ${tile.ring} ${
                  index === 0 ? "sm:col-span-2" : ""
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span className={`rounded-2xl p-3 shadow-xs ${tile.accent}`}>
                    <Icon className="h-6 w-6" />
                  </span>
                  <div>
                    <div className="text-base font-bold text-slate-900">
                      {tile.label}
                    </div>
                    <div className="text-xs text-slate-500">{tile.subtitle}</div>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-slate-700" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* IndexedDB Offline Sync Card */}
      {drafts.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-amber-950">
                IndexedDB Offline Drafts ({drafts.length})
              </h3>
              <p className="text-xs text-amber-800">
                {isOffline
                  ? "Waiting for network connection to auto-sync."
                  : "Connection available — ready to sync."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/complaints"
                className="rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
              >
                Review Queue
              </Link>
              <button
                type="button"
                disabled={isOffline || isSyncing}
                onClick={() => syncNow()}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                {isSyncing
                  ? shellStrings?.syncing || "Syncing..."
                  : shellStrings?.sync_now || "Sync Now"}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Ward Predictive Risk Snapshot */}
      {userWardAlert && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Ward Predictive Advisory
            </h3>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                userWardAlert.risk_level === "red"
                  ? "bg-rose-100 text-rose-800"
                  : userWardAlert.risk_level === "orange"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {userWardAlert.risk_level} risk
            </span>
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {userWardAlert.predicted_issue}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {userWardAlert.ward_id} • {userWardAlert.weather_trigger}
          </p>
        </section>
      )}

      {/* Quick Demo Role Switcher */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Demo Account Switcher
          </div>
          <Link
            href="/authority"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-teal-300 hover:bg-slate-800"
          >
            Authority Triage Workbench
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {DEMO_ACCOUNTS.map((acct) => {
            const active = user?.email === acct.email;
            return (
              <button
                key={acct.email}
                type="button"
                disabled={isOffline}
                onClick={() => switchDemoAccount(acct.email, acct.pass)}
                className={`rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                  active
                    ? "bg-teal-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {acct.label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
