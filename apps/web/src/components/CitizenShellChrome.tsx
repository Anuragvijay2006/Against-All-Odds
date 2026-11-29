"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Camera,
  FileText,
  Globe,
  Home,
  MapPin,
  Mic,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCitizen } from "@/lib/citizenContext";

export function CitizenShellChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    bundle,
    user,
    drafts,
    isOffline,
    isSyncing,
    lastSyncNotice,
    clearSyncNotice,
    syncNow,
  } = useCitizen();

  const homeStrings = bundle?.strings.home;
  const shellStrings = bundle?.strings.citizen_shell;

  const navItems = [
    { href: "/", label: "Home", icon: Home },
    { href: "/voice", label: homeStrings?.voice_assistant || "Voice", icon: Mic },
    { href: "/scanner", label: homeStrings?.problem_scanner || "Scan", icon: Camera },
    { href: "/map", label: homeStrings?.civic_map || "Map", icon: MapPin },
    { href: "/complaints", label: homeStrings?.my_complaints || "Reports", icon: FileText },
  ];

  return (
    <div className="min-h-screen bg-slate-100 pb-24">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-teal-600 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>
      {/* Top Mobile Shell Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-teal-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>CVI Citizen Shell</span>
            </div>
            <h1 className="truncate text-base font-bold tracking-tight">
              {bundle?.strings.app_title || "Civic Voice Intelligence"}
            </h1>
          </Link>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                isOffline
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50"
                  : "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40"
              }`}
            >
              {isOffline ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <Wifi className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {isOffline
                  ? shellStrings?.offline || "Offline"
                  : shellStrings?.online || "Online"}
              </span>
            </span>

            <Link
              href="/settings"
              aria-label={homeStrings?.language_settings || "Language Settings"}
              className={`rounded-xl p-2 transition ${
                pathname === "/settings"
                  ? "bg-teal-500 text-slate-950"
                  : "bg-slate-800 text-slate-200 hover:bg-slate-700"
              }`}
            >
              <Globe className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Pending IndexedDB Offline Drafts Banner */}
        {drafts.length > 0 && (
          <div className="border-t border-amber-500/30 bg-amber-950/80 px-4 py-2 text-xs text-amber-100">
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
              <span>
                {(shellStrings?.drafts_pending || "{count} offline draft(s) pending sync").replace(
                  "{count}",
                  String(drafts.length)
                )}
              </span>
              <button
                type="button"
                disabled={isOffline || isSyncing}
                onClick={() => syncNow()}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 font-semibold text-slate-950 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncing ? "animate-spin" : ""}`} />
                {isSyncing
                  ? shellStrings?.syncing || "Syncing..."
                  : shellStrings?.sync_now || "Sync Now"}
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Sync Result Toast */}
      {lastSyncNotice && (
        <div className="mx-auto mt-3 max-w-3xl px-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs font-medium text-teal-900">
            <span>{lastSyncNotice}</span>
            <button
              type="button"
              onClick={clearSyncNotice}
              className="rounded-md px-2 py-0.5 font-semibold text-teal-700 hover:bg-teal-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Active Citizen Context Strip */}
      <div className="mx-auto max-w-3xl px-4 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600 shadow-xs">
          <span>
            <strong className="text-slate-900">
              {user?.full_name || "Loading citizen..."}
            </strong>{" "}
            • {user?.ward_id || "WARD-JPR-14"}
          </span>
          <span className="flex items-center gap-2 font-medium text-teal-700">
            <span>{bundle?.language.native_name || "हिन्दी"}</span>
            {user?.role === "citizen" ? (
              <Link
                href="/rewards"
                className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900 hover:bg-amber-200"
              >
                {user.reward_points} pts
              </Link>
            ) : (
              <span>• {user?.role}</span>
            )}
          </span>
        </div>
      </div>

      {/* Main Content */}
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-4">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Citizen Navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-semibold transition ${
                  active ? "text-teal-700" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span
                  className={`rounded-xl p-1.5 ${
                    active ? "bg-teal-50 text-teal-700" : ""
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="max-w-[70px] truncate">{item.label}</span>
                {item.href === "/complaints" && drafts.length > 0 && (
                  <span className="absolute right-3 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-slate-950">
                    {drafts.length}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
