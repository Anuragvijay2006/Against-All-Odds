export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export interface LanguageMeta {
  code: string;
  name: string;
  native_name: string;
  speech_locale: string;
}

export interface I18nBundle {
  language: LanguageMeta;
  strings: {
    app_title: string;
    home: {
      voice_assistant: string;
      problem_scanner: string;
      civic_map: string;
      my_complaints: string;
      language_settings: string;
    };
    voice_flow: {
      welcome_scan: string;
      describe_problem: string;
      confirm_interpretation: string;
      ready_to_submit: string;
      safety_urgent_prefix: string;
      safety_standard_prefix: string;
      gps_fallback: string;
      scanner_fallback: string;
      noise_fallback: string;
    };
    categories: Record<string, string>;
    statuses: Record<string, string>;
  };
}

export interface UserPublic {
  id: string;
  email: string;
  full_name: string;
  role: "citizen" | "authority";
  preferred_language: string;
  ward_id: string | null;
  department: string | null;
  reward_points: number;
}

export interface Ward {
  id: string;
  name: string;
  city: string;
  state: string;
  center_lat: number;
  center_lng: number;
  population: number;
}

export interface ComplaintItem {
  id: string;
  ward_id: string;
  parent_cluster_id: string | null;
  category: string;
  severity: "low" | "moderate" | "high" | "critical";
  status: string;
  landmarks_text: string | null;
  language_code: string;
  regional_complaint_text: string;
  safety_precautions: string[];
  is_own_complaint: boolean;
  lat: number;
  lng: number;
  location_precision?: string;
  english_translation?: string;
  authenticity_score?: number;
  assigned_department?: string;
  created_at: string;
}

export interface PredictiveAlert {
  id: string;
  ward_id: string;
  risk_level: "red" | "orange" | "green";
  predicted_issue: string;
  failure_chain: string[];
  weather_trigger: string | null;
  confidence: number;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API ${res.status}: ${body}`);
  }
  return res.json() as Promise<T>;
}

export async function loginDemo(email: string, password: string) {
  return apiFetch<{ access_token: string; user: UserPublic }>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function updateLanguagePref(token: string, preferred_language: string) {
  return apiFetch<UserPublic>("/api/v1/auth/preferences", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ preferred_language }),
  });
}

export async function fetchLanguages() {
  return apiFetch<{ languages: LanguageMeta[] }>("/api/v1/i18n/languages");
}

export async function fetchLanguageBundle(langCode: string) {
  return apiFetch<I18nBundle>(`/api/v1/i18n/bundle/${langCode}`);
}

export async function fetchWards() {
  return apiFetch<{ wards: Ward[] }>("/api/v1/wards");
}

export async function fetchComplaints(token: string) {
  return apiFetch<{ role: string; count: number; complaints: ComplaintItem[] }>(
    "/api/v1/complaints",
    { headers: { Authorization: `Bearer ${token}` } }
  );
}

export async function fetchPredictiveAlerts() {
  return apiFetch<{ alerts: PredictiveAlert[] }>("/api/v1/alerts/predictive");
}
