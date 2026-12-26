CREATE TABLE monitor_source (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  name VARCHAR(128) NOT NULL,
  kind ENUM('stream', 'device', 'browser') NOT NULL,
  locator VARCHAR(1024) NOT NULL,
  status ENUM('stopped', 'running', 'error') NOT NULL,
  error_message VARCHAR(512) NULL,
  candidate_recording_id VARCHAR(64) NULL,
  candidate_started_at DATETIME(3) NULL,
  candidate_offset_ms INT NULL,
  candidate_count INT NOT NULL DEFAULT 0,
  last_window_started_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_monitor_source_org (organisation_id, created_at),
  KEY idx_monitor_source_status (status, kind),
  CONSTRAINT fk_monitor_source_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);

CREATE TABLE monitor_window (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  source_id CHAR(36) NOT NULL,
  started_at DATETIME(3) NOT NULL,
  ended_at DATETIME(3) NOT NULL,
  object_key VARCHAR(512) NOT NULL,
  status ENUM('pending', 'processing', 'succeeded', 'failed') NOT NULL,
  detection_id CHAR(36) NULL,
  decision VARCHAR(32) NULL,
  recording_document_id VARCHAR(64) NULL,
  offset_ms INT NULL,
  error_message VARCHAR(512) NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_monitor_window_start (source_id, started_at),
  KEY idx_monitor_window_source (source_id, started_at),
  CONSTRAINT fk_monitor_window_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id),
  CONSTRAINT fk_monitor_window_source FOREIGN KEY (source_id) REFERENCES monitor_source (id)
);

CREATE TABLE airplay (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  source_id CHAR(36) NOT NULL,
  recording_document_id VARCHAR(64) NOT NULL,
  started_at DATETIME(3) NOT NULL,
  ended_at DATETIME(3) NOT NULL,
  status ENUM('open', 'closed') NOT NULL,
  window_count INT NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_airplay_org_time (organisation_id, started_at),
  KEY idx_airplay_source_status (source_id, status),
  CONSTRAINT fk_airplay_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id),
  CONSTRAINT fk_airplay_source FOREIGN KEY (source_id) REFERENCES monitor_source (id)
);
