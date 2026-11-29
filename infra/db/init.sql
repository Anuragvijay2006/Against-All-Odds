-- Civic Voice Intelligence (CVI) PostgreSQL + PostGIS + pgvector Schema
-- Used automatically by Docker Compose or when deploying to PostgreSQL.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
-- Enable pgvector if installed on the PostgreSQL image:
-- CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS wards (
    id VARCHAR(32) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    city VARCHAR(80) NOT NULL,
    state VARCHAR(80) NOT NULL,
    center_lat DOUBLE PRECISION NOT NULL,
    center_lng DOUBLE PRECISION NOT NULL,
    geom GEOGRAPHY(Point, 4326),
    population INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(160) UNIQUE NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    role VARCHAR(24) NOT NULL CHECK (role IN ('citizen', 'authority', 'admin')),
    password_hash TEXT NOT NULL,
    preferred_language VARCHAR(16) NOT NULL DEFAULT 'hi',
    ward_id VARCHAR(32) REFERENCES wards(id),
    department VARCHAR(80),
    reward_points INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS infrastructure_assets (
    id VARCHAR(40) PRIMARY KEY,
    ward_id VARCHAR(32) NOT NULL REFERENCES wards(id),
    asset_type VARCHAR(48) NOT NULL,
    name VARCHAR(160) NOT NULL,
    condition_score INTEGER NOT NULL DEFAULT 70,
    last_inspected_at TIMESTAMPTZ,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    geom GEOGRAPHY(Point, 4326)
);

CREATE TABLE IF NOT EXISTS complaints (
    id VARCHAR(32) PRIMARY KEY,
    citizen_id UUID NOT NULL REFERENCES users(id),
    client_draft_id VARCHAR(128),
    parent_cluster_id VARCHAR(32),
    ward_id VARCHAR(32) NOT NULL REFERENCES wards(id),
    category VARCHAR(48) NOT NULL,
    severity VARCHAR(24) NOT NULL CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
    status VARCHAR(24) NOT NULL CHECK (status IN ('Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Reopened')),
    priority_score INTEGER NOT NULL DEFAULT 50,
    exact_lat DOUBLE PRECISION NOT NULL,
    exact_lng DOUBLE PRECISION NOT NULL,
    approx_lat DOUBLE PRECISION NOT NULL,
    approx_lng DOUBLE PRECISION NOT NULL,
    location_source VARCHAR(32) NOT NULL DEFAULT 'gps',
    scanner_mode VARCHAR(32) NOT NULL DEFAULT 'camera_scan',
    geom GEOGRAPHY(Point, 4326),
    landmarks_text VARCHAR(240),
    language_code VARCHAR(16) NOT NULL,
    raw_transcript TEXT,
    corrected_transcript TEXT,
    regional_complaint_text TEXT NOT NULL,
    english_translation TEXT NOT NULL,
    authenticity_score DOUBLE PRECISION NOT NULL DEFAULT 0.95,
    authenticity_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
    damage_origin_hypothesis TEXT,
    safety_precautions JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_department VARCHAR(80),
    assigned_officer_id UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    CONSTRAINT uq_complaints_citizen_draft UNIQUE (citizen_id, client_draft_id)
);

CREATE INDEX IF NOT EXISTS idx_complaints_geom ON complaints USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_complaints_ward_status ON complaints (ward_id, status);

CREATE TABLE IF NOT EXISTS complaint_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id VARCHAR(32) NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    media_type VARCHAR(24) NOT NULL CHECK (media_type IN ('scan_photo', 'raw_audio', 'resolution_photo')),
    raw_url TEXT NOT NULL,
    blurred_url TEXT,
    phash VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id VARCHAR(32) NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    old_status VARCHAR(24),
    new_status VARCHAR(24) NOT NULL,
    actor_id UUID REFERENCES users(id),
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS predictive_alerts (
    id VARCHAR(32) PRIMARY KEY,
    ward_id VARCHAR(32) NOT NULL REFERENCES wards(id),
    risk_level VARCHAR(16) NOT NULL CHECK (risk_level IN ('red', 'orange', 'green')),
    predicted_issue VARCHAR(160) NOT NULL,
    failure_chain JSONB NOT NULL DEFAULT '[]'::jsonb,
    weather_trigger VARCHAR(120),
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.8,
    valid_until TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS reward_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    citizen_id UUID NOT NULL REFERENCES users(id),
    complaint_id VARCHAR(32) REFERENCES complaints(id),
    points_delta INTEGER NOT NULL,
    reason VARCHAR(200) NOT NULL,
    milestone_unlocked VARCHAR(80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS resolution_feedback_calls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id VARCHAR(32) NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    citizen_id UUID NOT NULL REFERENCES users(id),
    language_code VARCHAR(16) NOT NULL DEFAULT 'hi',
    call_provider VARCHAR(32) NOT NULL DEFAULT 'mock_exotel',
    call_status VARCHAR(24) NOT NULL DEFAULT 'queued' CHECK (call_status IN ('queued', 'ringing', 'completed', 'reopened_by_citizen', 'no_answer')),
    prompt_script TEXT NOT NULL,
    dtmf_or_voice_reply VARCHAR(120),
    citizen_satisfied BOOLEAN,
    rating INTEGER CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
    auto_reopened BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);
