PRAGMA foreign_keys = ON;

CREATE TABLE jobs (
  id TEXT PRIMARY KEY CHECK(length(id) = 36),
  slug TEXT NOT NULL UNIQUE CHECK(length(slug) = 12),
  capability_hash TEXT NOT NULL CHECK(length(capability_hash) = 64),
  organization_name TEXT NOT NULL CHECK(length(organization_name) BETWEEN 1 AND 80),
  role_title TEXT NOT NULL CHECK(length(role_title) BETWEEN 1 AND 80),
  summary TEXT NOT NULL CHECK(length(summary) <= 300),
  region TEXT NOT NULL CHECK(region IN ('chubu', 'chugoku', 'hokkaido', 'kansai', 'kanto', 'kyushu', 'shikoku', 'tohoku')),
  prefecture TEXT NOT NULL CHECK(length(prefecture) BETWEEN 2 AND 8),
  museum_type TEXT NOT NULL CHECK(museum_type IN ('archive', 'art', 'cultural', 'history', 'nature', 'other', 'science')),
  employment TEXT NOT NULL CHECK(employment IN ('contract', 'fixed', 'part_time', 'permanent', 'temporary')),
  qualification TEXT NOT NULL CHECK(qualification IN ('none', 'preferred', 'required')),
  specialties TEXT NOT NULL CHECK(length(specialties) <= 180),
  application_method TEXT NOT NULL CHECK(application_method IN ('online', 'other', 'post')),
  source_url TEXT NOT NULL CHECK(length(source_url) <= 500),
  source_url_hash TEXT NOT NULL UNIQUE CHECK(length(source_url_hash) = 64),
  deadline TEXT NOT NULL CHECK(length(deadline) = 10),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'closed', 'hidden')),
  report_count INTEGER NOT NULL DEFAULT 0 CHECK(report_count >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX jobs_public_idx ON jobs(status, deadline, updated_at DESC);
CREATE INDEX jobs_filters_idx ON jobs(region, museum_type, employment, qualification, status);

CREATE TABLE job_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL CHECK(length(session_id) = 36),
  reporter_hash TEXT NOT NULL CHECK(length(reporter_hash) = 64),
  reason TEXT NOT NULL CHECK(reason IN ('closed', 'harmful', 'impersonation', 'other')),
  created_at INTEGER NOT NULL,
  is_qa INTEGER NOT NULL DEFAULT 0 CHECK(is_qa IN (0, 1)),
  UNIQUE(job_id, session_id),
  UNIQUE(job_id, reporter_hash)
);

CREATE TABLE product_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK(name IN (
    'visited',
    'directory_searched',
    'job_created',
    'job_opened',
    'source_opened',
    'job_updated',
    'job_closed',
    'job_deleted',
    'job_reported',
    'returned'
  )),
  session_id TEXT NOT NULL CHECK(length(session_id) = 36),
  job_id TEXT CHECK(job_id IS NULL OR length(job_id) = 36),
  day TEXT NOT NULL CHECK(length(day) = 10),
  created_at INTEGER NOT NULL,
  is_qa INTEGER NOT NULL DEFAULT 0 CHECK(is_qa IN (0, 1))
);

CREATE INDEX product_events_created_idx ON product_events(created_at);
CREATE INDEX product_events_name_day_idx ON product_events(name, day);
CREATE INDEX product_events_job_idx ON product_events(job_id, name);
