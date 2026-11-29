export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  (typeof window !== "undefined" &&
  window.location.hostname !== "localhost" &&
  window.location.hostname !== "127.0.0.1"
    ? ""
    : "http://localhost:8000");

export interface LanguageMeta {
  code: string;
  name: string;
  native_name: string;
  speech_locale: string;
}

export interface CitizenShellStrings {
  online: string;
  offline: string;
  drafts_pending: string;
  sync_now: string;
  syncing: string;
  save_offline: string;
  submit_now: string;
  retry_gps: string;
  manual_pin: string;
  upload_photo: string;
  manual_category: string;
  saved_offline_notice: string;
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
    citizen_shell?: CitizenShellStrings;
    rewards?: {
      title: string;
      points_label: string;
      next_milestone: string;
      milestones_title: string;
      history_title: string;
      leaderboard_title: string;
    };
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

export interface ComplaintHistoryItem {
  id: string;
  old_status: string | null;
  new_status: string;
  note: string | null;
  created_at: string;
}

export interface ComplaintMediaItem {
  id: string;
  media_type: string;
  url: string;
  created_at: string;
}

export interface ComplaintItem {
  id: string;
  client_draft_id?: string | null;
  ward_id: string;
  parent_cluster_id: string | null;
  category: string;
  severity: "low" | "moderate" | "high" | "critical";
  status: string;
  landmarks_text: string | null;
  language_code: string;
  regional_complaint_text: string;
  safety_precautions: string[];
  location_source?: string;
  scanner_mode?: string;
  is_own_complaint: boolean;
  lat: number;
  lng: number;
  location_precision?: string;
  english_translation?: string;
  authenticity_score?: number;
  assigned_department?: string;
  created_at: string;
  updated_at?: string;
  history?: ComplaintHistoryItem[];
  media_count?: number;
  media?: ComplaintMediaItem[];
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

export type LocationSource = "gps" | "manual_pin" | "ward_centroid" | "gps_fallback";
export type ScannerMode =
  | "five_second_scan"
  | "camera_scan"
  | "photo_upload"
  | "manual_category"
  | "scanner_fallback";

export interface SafetyAlert {
  is_urgent: boolean;
  prefix: string;
  precautions: string[];
}

export interface ScannerAnalyzeResponse {
  detected_category: string;
  detected_category_label: string;
  detected_state: string;
  severity: "low" | "moderate" | "high" | "critical";
  confidence: number;
  frames_analyzed: number;
  scan_duration_ms: number;
  damage_origin_hypothesis: string | null;
  visual_summary?: string | null;
  is_civic_issue?: boolean;
  ai_provider?: string;
  safety_alert: SafetyAlert;
  fallback_recommended: boolean;
  fallback_prompt: string | null;
}

export interface VoiceTranscribeResponse {
  language_code: string;
  speech_locale: string;
  noise_detected: boolean;
  noise_fallback_prompt: string | null;
  raw_transcript: string;
  corrected_transcript: string;
  detected_category: string;
  detected_category_label: string;
  detected_state: string;
  severity: "low" | "moderate" | "high" | "critical";
  regional_complaint_text: string;
  tts_complaint_only_text: string;
  english_translation: string;
  confirm_prompt: string;
  ready_to_submit_prompt: string;
  damage_origin_hypothesis: string | null;
  safety_alert: SafetyAlert;
  sla_hours: number;
}

export interface VoiceTtsResponse {
  language_code: string;
  speech_locale: string;
  complaint_only_text: string;
  tts_mode: "complaint_only";
  audio_provider: string;
}

export interface VoiceReceipt {
  receipt_number: string;
  complaint_id: string;
  submitted_at: string;
  ward_id: string;
  ward_name: string;
  category: string;
  severity: "low" | "moderate" | "high" | "critical";
  status: string;
  priority_score: number;
  assigned_department: string;
  estimated_sla_hours: number;
  tts_complaint_only_text: string;
  speech_locale: string;
  points_awarded: number;
  total_reward_points: number;
  safety_alert: SafetyAlert;
}

export interface VoiceSubmitPayload {
  client_draft_id?: string | null;
  ward_id: string | null;
  category: string;
  severity: "low" | "moderate" | "high" | "critical";
  lat: number | null;
  lng: number | null;
  location_source: LocationSource;
  scanner_mode: ScannerMode;
  landmarks_text: string;
  language_code: string;
  raw_transcript?: string | null;
  corrected_transcript?: string | null;
  regional_complaint_text: string;
  damage_origin_hypothesis?: string | null;
  frames?: string[];
  raw_audio_ref?: string | null;
}

export interface ComplaintDraftPayload {
  client_draft_id: string;
  ward_id: string | null;
  category: string;
  severity: "low" | "moderate" | "high" | "critical";
  lat: number | null;
  lng: number | null;
  location_source: LocationSource;
  scanner_mode: ScannerMode;
  landmarks_text: string;
  language_code: string;
  regional_complaint_text: string;
  raw_transcript?: string | null;
  corrected_transcript?: string | null;
  damage_origin_hypothesis?: string | null;
  media_data_url?: string | null;
  created_offline_at: string;
}

export interface SyncResultItem {
  client_draft_id: string | null;
  complaint_id: string;
  status: string;
  sync_status: "synced" | "duplicate_skipped";
  ward_id: string;
  assigned_department: string | null;
  created_at: string;
}

export interface SyncResponse {
  synced_count: number;
  deduplicated_count: number;
  total_processed: number;
  reward_points: number;
  results: SyncResultItem[];
}

export interface NearestWardResult {
  nearest_ward: Ward & { distance_km: number };
  alternatives: (Ward & { distance_km: number })[];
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

export async function fetchNearestWard(lat: number, lng: number) {
  return apiFetch<NearestWardResult>(
    `/api/v1/wards/nearest?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
  );
}

export async function fetchComplaints(token: string) {
  return apiFetch<{ role: string; count: number; complaints: ComplaintItem[] }>(
    "/api/v1/complaints",
    { headers: { Authorization: `Bearer ${token}` } }
  );
}

export async function fetchComplaintDetail(token: string, complaintId: string) {
  return apiFetch<{ complaint: ComplaintItem }>(
    `/api/v1/complaints/${encodeURIComponent(complaintId)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
}

export async function submitComplaint(token: string, payload: ComplaintDraftPayload) {
  return apiFetch<{ deduplicated: boolean; complaint: ComplaintItem }>(
    "/api/v1/complaints",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }
  );
}

export async function syncOfflineDrafts(token: string, drafts: ComplaintDraftPayload[]) {
  return apiFetch<SyncResponse>("/api/v1/complaints/sync", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ drafts }),
  });
}

export interface RewardMilestone {
  id: string;
  name: string;
  target_points: number;
  badge: string;
  perk: string;
  unlocked: boolean;
}

export interface RewardHistoryEntry {
  id: string;
  complaint_id: string | null;
  points_delta: number;
  reason: string;
  milestone_unlocked: string | null;
  created_at: string;
}

export interface WardLeaderboardEntry {
  rank: number;
  display_name: string;
  ward_id: string | null;
  reward_points: number;
  tier_name: string;
  is_current_user: boolean;
}

export interface RewardsProfileResponse {
  user: {
    id: string;
    full_name: string;
    ward_id: string | null;
    preferred_language: string;
  };
  total_points: number;
  current_tier: RewardMilestone;
  next_milestone: RewardMilestone | null;
  progress_pct: number;
  points_to_next: number;
  milestones: RewardMilestone[];
  stats: {
    total_reports: number;
    resolved_reports: number;
    ledger_events: number;
    rank: number;
    total_citizens: number;
  };
  history: RewardHistoryEntry[];
  leaderboard: WardLeaderboardEntry[];
}

export async function fetchPredictiveAlerts() {
  return apiFetch<{ alerts: PredictiveAlert[] }>("/api/v1/alerts/predictive");
}

export async function fetchRewardsProfile(token: string) {
  return apiFetch<RewardsProfileResponse>("/api/v1/rewards/profile", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function analyzeScannerFrames(
  token: string,
  payload: {
    frames: string[];
    hint_category?: string | null;
    language_code: string;
    scan_duration_ms?: number;
  }
) {
  return apiFetch<ScannerAnalyzeResponse>("/api/v1/scanner/analyze", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function transcribeVoice(
  token: string,
  payload: {
    raw_transcript?: string | null;
    audio_base64?: string | null;
    language_code: string;
    scanner_category?: string | null;
    scanner_severity?: string | null;
    landmarks_text?: string | null;
    noise_level_db?: number | null;
  }
) {
  return apiFetch<VoiceTranscribeResponse>("/api/v1/voice/transcribe", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function fetchComplaintOnlyTts(
  token: string,
  complaint_text: string,
  language_code: string
) {
  return apiFetch<VoiceTtsResponse>("/api/v1/voice/tts-preview", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ complaint_text, language_code }),
  });
}

export async function submitVoiceComplaint(
  token: string,
  payload: VoiceSubmitPayload
) {
  return apiFetch<{ receipt: VoiceReceipt; complaint: ComplaintItem }>(
    "/api/v1/voice/submit",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }
  );
}

// --- Phase 3: Authenticity Triage, Privacy Blurring, Duplicate Clustering & R/O/G Density ---

export interface RogHotspot {
  cluster_id: string;
  risk_level: "red" | "orange" | "green";
  category: string;
  complaint_count: number;
  lat: number;
  lng: number;
  location_precision: string;
  landmarks_text: string | null;
  retained_complaint_ids?: string[];
}

export interface RogWardDensity {
  ward_id: string;
  ward_name: string;
  city: string;
  center_lat: number;
  center_lng: number;
  density_level: "red" | "orange" | "green";
  density_score: number;
  active_complaints: number;
  total_complaints: number;
  critical_high_count: number;
  duplicate_cluster_count: number;
  predictive_risk_level: "red" | "orange" | "green";
  category_breakdown: Record<string, number>;
  hotspots: RogHotspot[];
  avg_authenticity_score?: number;
  flagged_count?: number;
}

export interface RogDensityResponse {
  summary: {
    total_wards: number;
    red_wards: number;
    orange_wards: number;
    green_wards: number;
  };
  wards: RogWardDensity[];
}

export interface TriageMediaItem {
  id: string;
  media_type: string;
  url: string;
  privacy_blurred: boolean;
  phash: string | null;
}

export interface AuthenticityCheckItem {
  check: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface TriageComplaintItem {
  id: string;
  ward_id: string;
  parent_cluster_id: string | null;
  clustered_duplicates_count: number;
  category: string;
  severity: "low" | "moderate" | "high" | "critical";
  status: string;
  priority_score: number;
  lat: number;
  lng: number;
  landmarks_text: string | null;
  scanner_mode: string;
  location_source: string;
  regional_complaint_text: string;
  english_translation: string;
  authenticity_score: number;
  authenticity_verdict: "verified" | "review_needed" | "flagged";
  authenticity_flags: string[];
  authenticity_checks: AuthenticityCheckItem[];
  assigned_department: string | null;
  created_at: string;
  media: TriageMediaItem[];
}

export interface DuplicateClusterMember {
  id: string;
  category: string;
  severity: string;
  status: string;
  is_primary: boolean;
  english_translation: string;
  regional_complaint_text: string;
  lat: number;
  lng: number;
  created_at: string;
}

export interface DuplicateCluster {
  primary_complaint_id: string;
  ward_id: string;
  category: string;
  severity: string;
  status: string;
  priority_score: number;
  landmarks_text: string | null;
  cluster_size: number;
  retained_ids: string[];
  members: DuplicateClusterMember[];
}

export interface DuplicateCandidatePair {
  suggested_primary_id: string;
  candidate_duplicate_id: string;
  ward_id: string;
  distance_meters: number;
  match_reasons: string[];
  primary_summary: string;
  duplicate_summary: string;
}

export interface AuthorityTriageResponse {
  counts: {
    total: number;
    filtered: number;
    verified: number;
    review_needed: number;
    flagged: number;
    active_clusters: number;
    candidate_duplicates: number;
  };
  density: RogDensityResponse;
  clusters: {
    active_clusters: DuplicateCluster[];
    candidate_pairs: DuplicateCandidatePair[];
  };
  items: TriageComplaintItem[];
}

export interface PrivacyBlurPreviewResponse {
  phash: string;
  blurred_url: string;
  faces_blurred: number;
  plates_blurred: number;
  flags: string[];
  regions: {
    kind: "face" | "license_plate";
    x_pct: number;
    y_pct: number;
    w_pct: number;
    h_pct: number;
    confidence: number;
  }[];
}

export async function fetchRogDensity(token: string, wardId?: string) {
  const qs = wardId && wardId !== "ALL" ? `?ward_id=${encodeURIComponent(wardId)}` : "";
  return apiFetch<RogDensityResponse>(`/api/v1/triage/density${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchAuthorityTriage(
  token: string,
  wardId?: string,
  verdict?: string
) {
  const params = new URLSearchParams();
  if (wardId && wardId !== "ALL") params.set("ward_id", wardId);
  if (verdict && verdict !== "ALL") params.set("verdict", verdict);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<AuthorityTriageResponse>(`/api/v1/authority/triage${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function runComplaintTriage(
  token: string,
  complaintId: string,
  payload: {
    redact_faces?: boolean;
    redact_plates?: boolean;
    override_verdict?: "verified" | "flagged" | null;
    note?: string;
  }
) {
  return apiFetch<{
    complaint_id: string;
    authenticity_score: number;
    verdict: string;
    flags: string[];
  }>(`/api/v1/authority/triage/${encodeURIComponent(complaintId)}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function previewPrivacyBlur(
  token: string,
  payload: {
    media_data_url: string;
    category: string;
    redact_faces?: boolean;
    redact_plates?: boolean;
  }
) {
  return apiFetch<PrivacyBlurPreviewResponse>("/api/v1/authority/privacy-blur", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function mergeDuplicateCluster(
  token: string,
  primaryId: string,
  childIds: string[],
  note?: string
) {
  return apiFetch<{
    primary_complaint_id: string;
    merged_ids: string[];
    retained_member_ids: string[];
    cluster_size: number;
    updated_priority_score: number;
  }>("/api/v1/authority/clusters/merge", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ primary_id: primaryId, child_ids: childIds, note }),
  });
}

export async function unmergeDuplicateCluster(
  token: string,
  complaintId: string,
  note?: string
) {
  return apiFetch<{
    complaint_id: string;
    previous_cluster_id: string | null;
    detached: boolean;
  }>("/api/v1/authority/clusters/unmerge", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ complaint_id: complaintId, note }),
  });
}

// --- Phase 4: Dual Interactive Civic Map (Citizen approx/voice vs Authority exact/heatmap/clusters) ---

export interface MapPinItem {
  id: string;
  ward_id: string;
  category: string;
  severity: "low" | "moderate" | "high" | "critical";
  status: string;
  lat: number;
  lng: number;
  location_precision: "exact" | "approximate";
  privacy_radius_meters: number;
  landmarks_text: string | null;
  language_code: string;
  regional_complaint_text: string;
  safety_precautions: string[];
  is_own_complaint: boolean;
  created_at: string;
  english_translation?: string;
  priority_score?: number;
  authenticity_score?: number;
  authenticity_flags?: string[];
  parent_cluster_id?: string | null;
  assigned_department?: string | null;
}

export interface MapClusterMarker {
  primary_complaint_id: string;
  ward_id: string;
  category: string;
  severity: string;
  status: string;
  priority_score: number;
  cluster_size: number;
  retained_ids: string[];
  lat: number;
  lng: number;
  landmarks_text: string | null;
}

export interface MapHeatmapPoint {
  complaint_id: string;
  ward_id: string;
  category: string;
  lat: number;
  lng: number;
  weight: number;
  risk_level: "red" | "orange" | "green";
}

export interface MapInfraAsset {
  id: string;
  ward_id: string;
  asset_type: string;
  name: string;
  condition_score: number;
  lat: number;
  lng: number;
}

export interface MapLayersResponse {
  mode: "citizen" | "authority";
  privacy_policy: string;
  density: RogDensityResponse;
  pins: MapPinItem[];
  clusters: MapClusterMarker[];
  heatmap_points: MapHeatmapPoint[];
  assets: MapInfraAsset[];
}

export interface MapVoiceSummaryResponse {
  ward_id: string;
  ward_label: string;
  language_code: string;
  speech_locale: string;
  risk_level: "red" | "orange" | "green";
  active_count: number;
  urgent_count: number;
  top_category: string;
  top_category_label: string;
  voice_summary_text: string;
}

export interface ReverseGeocodeResponse {
  ward_id: string;
  ward_name: string;
  city: string;
  state: string;
  distance_km: number;
  suggested_landmark: string;
  provider: string;
}

export async function fetchMapLayers(
  token: string,
  filters?: { wardId?: string; category?: string; status?: string }
) {
  const params = new URLSearchParams();
  if (filters?.wardId && filters.wardId !== "ALL") params.set("ward_id", filters.wardId);
  if (filters?.category && filters.category !== "ALL") params.set("category", filters.category);
  if (filters?.status && filters.status !== "ALL") params.set("status", filters.status);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<MapLayersResponse>(`/api/v1/map/layers${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchMapVoiceSummary(
  token: string,
  wardId?: string,
  languageCode?: string
) {
  const params = new URLSearchParams();
  if (wardId && wardId !== "ALL") params.set("ward_id", wardId);
  if (languageCode) params.set("language_code", languageCode);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<MapVoiceSummaryResponse>(`/api/v1/map/voice-summary${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function reverseGeocodePin(token: string, lat: number, lng: number) {
  return apiFetch<ReverseGeocodeResponse>(
    `/api/v1/map/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
}

// --- Phase 5: Authority Dashboard, Visual Analytics & Submitted -> Resolved Workflow ---

export interface AuthorityDashboardKpis {
  total_complaints: number;
  open_complaints: number;
  in_progress_count: number;
  resolved_count: number;
  resolution_rate: number;
  avg_resolution_hours: number;
  sla_breach_count: number;
  resolution_photos_count: number;
  clustered_duplicates_saved: number;
}

export interface AuthorityWorkflowItem {
  id: string;
  ward_id: string;
  ward_name: string;
  parent_cluster_id: string | null;
  clustered_duplicates_count: number;
  category: string;
  severity: "low" | "moderate" | "high" | "critical";
  status: string;
  priority_score: number;
  assigned_department: string | null;
  lat: number;
  lng: number;
  landmarks_text: string | null;
  regional_complaint_text: string;
  english_translation: string;
  authenticity_score: number;
  sla_hours: number;
  age_hours: number;
  is_sla_breached: boolean;
  has_resolution_photo: boolean;
  allowed_next_statuses: string[];
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  media: (TriageMediaItem & { created_at: string })[];
  history: ComplaintHistoryItem[];
}

export interface AuthorityDashboardResponse {
  kpis: AuthorityDashboardKpis;
  analytics: {
    by_status: { status: string; count: number }[];
    by_category: { category: string; total: number; resolved: number; open: number }[];
    by_severity: { severity: string; count: number }[];
    by_ward: {
      ward_id: string;
      ward_name: string;
      total: number;
      resolved: number;
      open: number;
      resolution_rate: number;
      density_level: "red" | "orange" | "green";
      density_score: number;
    }[];
    by_department: { department: string; total: number; open: number; resolved: number }[];
    trend_series: { date: string; label: string; submitted: number; resolved: number }[];
  };
  filters: {
    departments: string[];
    statuses: string[];
  };
  items: AuthorityWorkflowItem[];
}

export async function fetchAuthorityDashboard(
  token: string,
  filters?: { wardId?: string; department?: string; status?: string }
) {
  const params = new URLSearchParams();
  if (filters?.wardId && filters.wardId !== "ALL") params.set("ward_id", filters.wardId);
  if (filters?.department && filters.department !== "ALL")
    params.set("department", filters.department);
  if (filters?.status && filters.status !== "ALL") params.set("status", filters.status);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<AuthorityDashboardResponse>(`/api/v1/authority/dashboard${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function updateComplaintWorkflowStatus(
  token: string,
  complaintId: string,
  payload: {
    new_status: string;
    assigned_department?: string;
    note?: string;
    resolution_photo_data_url?: string;
    sync_cluster?: boolean;
  }
) {
  return apiFetch<{
    complaint_id: string;
    old_status: string;
    new_status: string;
    assigned_department: string | null;
    resolved_at: string | null;
    resolution_photo?: {
      resolution_verification?: {
        has_before_photo: boolean;
        is_same_location_context: boolean;
        is_issue_resolved: boolean;
        match_score: number;
        verification_summary: string;
      } | null;
    } | null;
    citizen_points_awarded: number;
    feedback_call_id?: string | null;
    synced_cluster_ids: string[];
    allowed_next_statuses: string[];
  }>(`/api/v1/authority/complaints/${encodeURIComponent(complaintId)}/status`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function uploadResolutionPhoto(
  token: string,
  complaintId: string,
  photoDataUrl: string,
  note?: string
) {
  return apiFetch<{
    complaint_id: string;
    media_id: string;
    media_type: string;
    url: string;
    privacy_blurred: boolean;
    phash: string;
  }>(`/api/v1/authority/complaints/${encodeURIComponent(complaintId)}/resolution-photo`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ photo_data_url: photoDataUrl, note }),
  });
}

// --- Phase 6: Automated Resolution-Feedback Calls + Seasonal/Weather Predictive Failure Engine ---

export interface WardForecast {
  alert_id: string | null;
  ward_id: string;
  ward_name: string;
  risk_level: "red" | "orange" | "green";
  risk_score: number;
  predicted_issue: string;
  failure_chain: string[];
  weather_trigger: string;
  confidence: number;
  recommended_preventive_action: string;
  active_complaint_count: number;
  lowest_asset_condition: number;
  linked_asset_ids: string[];
}

export interface PredictiveEngineResponse {
  weather_context: {
    season: string;
    season_label: string;
    rainfall_mm_24h: number;
    temp_c: number;
    humidity_pct: number;
    wind_kmh: number;
    weather_trigger: string;
    provider: string;
  };
  summary: {
    total_wards: number;
    red_alerts: number;
    orange_alerts: number;
    green_alerts: number;
    persisted: boolean;
  };
  forecasts: WardForecast[];
}

export interface ResolutionFeedbackCallItem {
  id: string;
  complaint_id: string;
  citizen_id: string;
  ward_id: string | null;
  category: string | null;
  landmarks_text: string | null;
  complaint_status: string | null;
  language_code: string;
  speech_locale: string;
  call_provider: string;
  call_status: "queued" | "ringing" | "completed" | "reopened_by_citizen" | "no_answer";
  prompt_script: string;
  dtmf_or_voice_reply: string | null;
  citizen_satisfied: boolean | null;
  rating: number | null;
  auto_reopened: boolean;
  created_at: string;
  completed_at: string | null;
}

export interface AuthorityFeedbackCallsResponse {
  kpis: {
    total_calls: number;
    queued_calls: number;
    completed_calls: number;
    reopened_count: number;
    satisfaction_rate: number;
  };
  resolved_without_call_ids: string[];
  calls: ResolutionFeedbackCallItem[];
}

export async function fetchAuthorityPredictions(token: string, season = "auto") {
  return apiFetch<PredictiveEngineResponse>(
    `/api/v1/authority/predictions?season=${encodeURIComponent(season)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
}

export async function runPredictiveFailureEngine(
  token: string,
  payload: {
    season: string;
    rainfall_mm_override?: number | null;
    temp_c_override?: number | null;
    persist?: boolean;
  }
) {
  return apiFetch<PredictiveEngineResponse>("/api/v1/authority/predictions/run", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export async function fetchAuthorityFeedbackCalls(token: string) {
  return apiFetch<AuthorityFeedbackCallsResponse>("/api/v1/authority/feedback-calls", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function triggerFeedbackCall(token: string, complaintId: string) {
  return apiFetch<{ call: ResolutionFeedbackCallItem }>(
    `/api/v1/authority/complaints/${encodeURIComponent(complaintId)}/feedback-call`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }
  );
}

export async function fetchMyFeedbackCalls(token: string) {
  return apiFetch<{ calls: ResolutionFeedbackCallItem[] }>("/api/v1/feedback-calls/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function respondFeedbackCall(
  token: string,
  callId: string,
  payload: {
    satisfied: boolean;
    rating?: number;
    dtmf_or_voice_reply?: string;
    citizen_note?: string;
  }
) {
  return apiFetch<{
    call: ResolutionFeedbackCallItem;
    complaint_status: string;
    auto_reopened: boolean;
    citizen_points_awarded: number;
  }>(`/api/v1/feedback-calls/${encodeURIComponent(callId)}/respond`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}
