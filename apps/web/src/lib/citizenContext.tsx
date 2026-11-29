"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ComplaintDraftPayload,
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
  submitComplaint,
  syncOfflineDrafts,
  updateLanguagePref,
} from "./api";
import {
  OfflineDraftRecord,
  createClientDraftId,
  listOfflineDrafts,
  loadBootstrapCache,
  removeOfflineDraft,
  saveBootstrapCache,
  saveOfflineDraft,
} from "./offlineDb";

export const DEMO_ACCOUNTS = [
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
] as const;

export interface VoiceHandoffNote {
  transcript: string;
  languageCode: string;
  suggestedCategory?: string;
  severity?: "low" | "moderate" | "high" | "critical";
  detectedState?: string;
  frames?: string[];
  scannerMode?: ComplaintDraftPayload["scanner_mode"];
  damageOriginHypothesis?: string | null;
  safetyAlert?: {
    is_urgent: boolean;
    prefix: string;
    precautions: string[];
  };
  wardId?: string;
  lat?: number | null;
  lng?: number | null;
  locationSource?: ComplaintDraftPayload["location_source"];
  landmarksText?: string;
}

interface CitizenContextValue {
  token: string;
  user: UserPublic | null;
  languages: LanguageMeta[];
  langCode: string;
  bundle: I18nBundle | null;
  wards: Ward[];
  complaints: ComplaintItem[];
  alerts: PredictiveAlert[];
  drafts: OfflineDraftRecord[];
  isNetworkOnline: boolean;
  simulateOffline: boolean;
  isOffline: boolean;
  isSyncing: boolean;
  apiError: string | null;
  lastSyncNotice: string | null;
  voiceNote: VoiceHandoffNote | null;
  setVoiceNote: (note: VoiceHandoffNote | null) => void;
  setSimulateOffline: (next: boolean) => void;
  switchDemoAccount: (email: string, pass: string) => Promise<void>;
  changeLanguage: (nextCode: string) => Promise<void>;
  refreshComplaints: () => Promise<void>;
  enqueueOfflineDraft: (
    payload: Omit<ComplaintDraftPayload, "client_draft_id" | "created_offline_at">
  ) => Promise<OfflineDraftRecord>;
  submitOrQueueComplaint: (
    payload: Omit<ComplaintDraftPayload, "client_draft_id" | "created_offline_at">,
    forceOffline?: boolean
  ) => Promise<{ mode: "synced" | "queued"; complaint?: ComplaintItem; draft?: OfflineDraftRecord }>;
  applyServerPointsUpdate: (nextPoints: number) => Promise<void>;
  syncNow: () => Promise<void>;
  deleteDraft: (clientDraftId: string) => Promise<void>;
  clearSyncNotice: () => void;
  largeText: boolean;
  highContrast: boolean;
  setLargeText: (next: boolean) => void;
  setHighContrast: (next: boolean) => void;
}

const CitizenContext = createContext<CitizenContextValue | null>(null);

export function CitizenProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<UserPublic | null>(null);
  const [languages, setLanguages] = useState<LanguageMeta[]>([]);
  const [langCode, setLangCode] = useState<string>("hi");
  const [bundle, setBundle] = useState<I18nBundle | null>(null);
  const [wards, setWards] = useState<Ward[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [alerts, setAlerts] = useState<PredictiveAlert[]>([]);
  const [drafts, setDrafts] = useState<OfflineDraftRecord[]>([]);
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(true);
  const [simulateOffline, setSimulateOfflineState] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [lastSyncNotice, setLastSyncNotice] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<VoiceHandoffNote | null>(null);
  const [largeText, setLargeTextState] = useState<boolean>(false);
  const [highContrast, setHighContrastState] = useState<boolean>(false);

  const syncingRef = useRef(false);
  const isOffline = !isNetworkOnline || simulateOffline;

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem("cvi_a11y_prefs");
      if (saved) {
        const parsed = JSON.parse(saved) as { largeText?: boolean; highContrast?: boolean };
        if (typeof parsed.largeText === "boolean") setLargeTextState(parsed.largeText);
        if (typeof parsed.highContrast === "boolean") setHighContrastState(parsed.highContrast);
      }
    } catch {
      /* ignore localStorage parse issues */
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.textSize = largeText ? "large" : "normal";
    document.documentElement.dataset.contrast = highContrast ? "high" : "standard";
    try {
      window.localStorage.setItem(
        "cvi_a11y_prefs",
        JSON.stringify({ largeText, highContrast })
      );
    } catch {
      /* ignore storage errors */
    }
  }, [largeText, highContrast]);

  const reloadDrafts = useCallback(async () => {
    const items = await listOfflineDrafts();
    setDrafts(items);
    return items;
  }, []);

  const refreshComplaints = useCallback(async () => {
    if (!token || isOffline) return;
    try {
      const res = await fetchComplaints(token);
      setComplaints(res.complaints);
      await saveBootstrapCache({ complaints: res.complaints });
    } catch {
      // Keep cached complaints if backend is temporarily unreachable
    }
  }, [token, isOffline]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsNetworkOnline(window.navigator.onLine);

    const onOnline = () => setIsNetworkOnline(true);
    const onOffline = () => setIsNetworkOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const cached = await loadBootstrapCache();
      if (!active) return;

      if (cached.languages) setLanguages(cached.languages);
      if (cached.bundle) setBundle(cached.bundle);
      if (cached.wards) setWards(cached.wards);
      if (cached.alerts) setAlerts(cached.alerts);
      if (cached.complaints) setComplaints(cached.complaints);
      if (cached.user) setUser(cached.user);
      if (cached.token) setToken(cached.token);
      if (cached.langCode) setLangCode(cached.langCode);

      await reloadDrafts();

      if (typeof window !== "undefined" && !window.navigator.onLine) {
        return;
      }

      try {
        const [langsRes, wardsRes, alertsRes] = await Promise.all([
          fetchLanguages(),
          fetchWards(),
          fetchPredictiveAlerts(),
        ]);
        if (!active) return;

        setLanguages(langsRes.languages);
        setWards(wardsRes.wards);
        setAlerts(alertsRes.alerts);

        let activeToken = cached.token || "";
        let activeUser = cached.user || null;
        if (!activeToken || !activeUser) {
          const auth = await loginDemo("citizen@cvi.in", "citizen123");
          activeToken = auth.access_token;
          activeUser = auth.user;
        }
        if (!active) return;

        setToken(activeToken);
        setUser(activeUser);
        const preferred = cached.langCode || activeUser.preferred_language;
        setLangCode(preferred);

        const [bundleRes, complaintsRes] = await Promise.all([
          fetchLanguageBundle(preferred),
          fetchComplaints(activeToken),
        ]);
        if (!active) return;

        setBundle(bundleRes);
        setComplaints(complaintsRes.complaints);
        setApiError(null);

        await saveBootstrapCache({
          token: activeToken,
          user: activeUser,
          langCode: preferred,
          languages: langsRes.languages,
          bundle: bundleRes,
          wards: wardsRes.wards,
          alerts: alertsRes.alerts,
          complaints: complaintsRes.complaints,
        });
      } catch (err) {
        if (!active) return;
        setApiError(
          err instanceof Error
            ? `Offline cache active — FastAPI backend unreachable (${err.message})`
            : "Backend unavailable — running in offline cache mode"
        );
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [reloadDrafts]);

  useEffect(() => {
    if (isOffline) return;
    let active = true;
    fetchLanguageBundle(langCode)
      .then(async (res) => {
        if (!active) return;
        setBundle(res);
        await saveBootstrapCache({ bundle: res, langCode });
      })
      .catch(() => {
        // Keep cached bundle when offline
      });
    return () => {
      active = false;
    };
  }, [langCode, isOffline]);

  const syncNow = useCallback(async () => {
    if (syncingRef.current || isOffline || !token) return;
    const currentDrafts = await listOfflineDrafts();
    if (!currentDrafts.length) return;

    syncingRef.current = true;
    setIsSyncing(true);
    try {
      for (const item of currentDrafts) {
        await saveOfflineDraft({ ...item, sync_status: "syncing", last_error: null });
      }
      await reloadDrafts();

      const res = await syncOfflineDrafts(token, currentDrafts);
      for (const result of res.results) {
        if (result.client_draft_id) {
          await removeOfflineDraft(result.client_draft_id);
        }
      }
      await reloadDrafts();

      if (user) {
        const updatedUser = { ...user, reward_points: res.reward_points };
        setUser(updatedUser);
        await saveBootstrapCache({ user: updatedUser });
      }

      const complaintsRes = await fetchComplaints(token);
      setComplaints(complaintsRes.complaints);
      await saveBootstrapCache({ complaints: complaintsRes.complaints });

      setApiError(null);
      setLastSyncNotice(
        `Synced ${res.synced_count} offline draft(s)` +
          (res.deduplicated_count > 0
            ? ` (${res.deduplicated_count} already synced)`
            : "") +
          "."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sync failed";
      const latest = await listOfflineDrafts();
      for (const item of latest) {
        await saveOfflineDraft({
          ...item,
          sync_status: "failed",
          retry_count: item.retry_count + 1,
          last_error: msg,
        });
      }
      await reloadDrafts();
      setLastSyncNotice(`Sync paused (${msg}). Drafts remain safely in IndexedDB.`);
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [isOffline, token, reloadDrafts, user]);

  // Automatically sync pending IndexedDB drafts as soon as connectivity returns
  useEffect(() => {
    if (!isOffline && token && drafts.length > 0) {
      syncNow();
    }
  }, [isOffline, token, drafts.length, syncNow]);

  const switchDemoAccount = useCallback(
    async (email: string, pass: string) => {
      if (isOffline) {
        setApiError("Cannot switch accounts while offline.");
        return;
      }
      setApiError(null);
      try {
        const auth = await loginDemo(email, pass);
        setToken(auth.access_token);
        setUser(auth.user);
        setLangCode(auth.user.preferred_language);
        const [bundleRes, complaintsRes] = await Promise.all([
          fetchLanguageBundle(auth.user.preferred_language),
          fetchComplaints(auth.access_token),
        ]);
        setBundle(bundleRes);
        setComplaints(complaintsRes.complaints);
        await saveBootstrapCache({
          token: auth.access_token,
          user: auth.user,
          langCode: auth.user.preferred_language,
          bundle: bundleRes,
          complaints: complaintsRes.complaints,
        });
      } catch (err) {
        setApiError(err instanceof Error ? err.message : "Login failed");
      }
    },
    [isOffline]
  );

  const changeLanguage = useCallback(
    async (nextCode: string) => {
      setLangCode(nextCode);
      await saveBootstrapCache({ langCode: nextCode });
      if (token && !isOffline) {
        try {
          const updated = await updateLanguagePref(token, nextCode);
          setUser(updated);
          await saveBootstrapCache({ user: updated });
        } catch {
          // Offline language preference remains saved locally
        }
      }
    },
    [token, isOffline]
  );

  const enqueueOfflineDraft = useCallback(
    async (
      payload: Omit<ComplaintDraftPayload, "client_draft_id" | "created_offline_at">
    ): Promise<OfflineDraftRecord> => {
      const record: OfflineDraftRecord = {
        ...payload,
        client_draft_id: createClientDraftId(),
        created_offline_at: new Date().toISOString(),
        sync_status: "pending",
        retry_count: 0,
        last_error: null,
        user_email: user?.email || "citizen@cvi.in",
      };
      await saveOfflineDraft(record);
      await reloadDrafts();
      return record;
    },
    [reloadDrafts, user?.email]
  );

  const submitOrQueueComplaint = useCallback(
    async (
      payload: Omit<ComplaintDraftPayload, "client_draft_id" | "created_offline_at">,
      forceOffline = false
    ) => {
      const draftPayload: ComplaintDraftPayload = {
        ...payload,
        client_draft_id: createClientDraftId(),
        created_offline_at: new Date().toISOString(),
      };

      if (forceOffline || isOffline || !token) {
        const record: OfflineDraftRecord = {
          ...draftPayload,
          sync_status: "pending",
          retry_count: 0,
          last_error: null,
          user_email: user?.email || "citizen@cvi.in",
        };
        await saveOfflineDraft(record);
        await reloadDrafts();
        return { mode: "queued" as const, draft: record };
      }

      try {
        const res = await submitComplaint(token, draftPayload);
        await refreshComplaints();
        if (user && user.role === "citizen" && !res.deduplicated) {
          const updatedUser = { ...user, reward_points: user.reward_points + 15 };
          setUser(updatedUser);
          await saveBootstrapCache({ user: updatedUser });
        }
        return { mode: "synced" as const, complaint: res.complaint };
      } catch (err) {
        // Network failure during submit automatically falls back to IndexedDB offline draft!
        const record: OfflineDraftRecord = {
          ...draftPayload,
          sync_status: "pending",
          retry_count: 0,
          last_error: err instanceof Error ? err.message : "Network drop during submit",
          user_email: user?.email || "citizen@cvi.in",
        };
        await saveOfflineDraft(record);
        await reloadDrafts();
        return { mode: "queued" as const, draft: record };
      }
    },
    [isOffline, token, user, reloadDrafts, refreshComplaints]
  );

  const deleteDraft = useCallback(
    async (clientDraftId: string) => {
      await removeOfflineDraft(clientDraftId);
      await reloadDrafts();
    },
    [reloadDrafts]
  );

  const applyServerPointsUpdate = useCallback(
    async (nextPoints: number) => {
      if (user) {
        const updated = { ...user, reward_points: nextPoints };
        setUser(updated);
        await saveBootstrapCache({ user: updated });
      }
      await refreshComplaints();
    },
    [user, refreshComplaints]
  );

  const value = useMemo<CitizenContextValue>(
    () => ({
      token,
      user,
      languages,
      langCode,
      bundle,
      wards,
      complaints,
      alerts,
      drafts,
      isNetworkOnline,
      simulateOffline,
      isOffline,
      isSyncing,
      apiError,
      lastSyncNotice,
      voiceNote,
      setVoiceNote,
      setSimulateOffline: setSimulateOfflineState,
      switchDemoAccount,
      changeLanguage,
      refreshComplaints,
      enqueueOfflineDraft,
      submitOrQueueComplaint,
      applyServerPointsUpdate,
      syncNow,
      deleteDraft,
      clearSyncNotice: () => setLastSyncNotice(null),
      largeText,
      highContrast,
      setLargeText: setLargeTextState,
      setHighContrast: setHighContrastState,
    }),
    [
      token,
      user,
      languages,
      langCode,
      bundle,
      wards,
      complaints,
      alerts,
      drafts,
      isNetworkOnline,
      simulateOffline,
      isOffline,
      isSyncing,
      apiError,
      lastSyncNotice,
      voiceNote,
      switchDemoAccount,
      changeLanguage,
      refreshComplaints,
      enqueueOfflineDraft,
      submitOrQueueComplaint,
      applyServerPointsUpdate,
      syncNow,
      deleteDraft,
      largeText,
      highContrast,
    ]
  );

  return <CitizenContext.Provider value={value}>{children}</CitizenContext.Provider>;
}

export function useCitizen() {
  const ctx = useContext(CitizenContext);
  if (!ctx) {
    throw new Error("useCitizen must be used inside CitizenProvider");
  }
  return ctx;
}
