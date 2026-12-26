CREATE TABLE organisation_ref (
  id CHAR(36) PRIMARY KEY,
  document_id VARCHAR(64) NOT NULL,
  display_name VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_organisation_document (document_id)
);

CREATE TABLE portal_user (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_portal_user_email (email)
);

CREATE TABLE membership (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  organisation_id CHAR(36) NOT NULL,
  role ENUM('administrador', 'gestor_repertorio', 'auditor') NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_membership (user_id, organisation_id),
  CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES portal_user (id),
  CONSTRAINT fk_membership_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);

CREATE TABLE session (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_session_token (token_hash),
  KEY idx_session_user (user_id),
  CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES portal_user (id)
);

CREATE TABLE reference_asset (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  recording_document_id VARCHAR(64) NOT NULL,
  checksum_sha256 CHAR(64) NOT NULL,
  object_key VARCHAR(512) NOT NULL,
  format VARCHAR(64) NOT NULL,
  byte_size BIGINT NOT NULL,
  duration_ms INT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_asset_checksum (organisation_id, checksum_sha256),
  KEY idx_asset_recording (recording_document_id),
  CONSTRAINT fk_asset_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);

CREATE TABLE index_publication (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  version_label VARCHAR(64) NOT NULL,
  extractor_version VARCHAR(64) NOT NULL,
  profile_version VARCHAR(64) NOT NULL,
  status ENUM('building', 'active', 'superseded', 'failed') NOT NULL,
  artifact_key VARCHAR(512) NULL,
  checksum_sha256 CHAR(64) NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_index_version (version_label),
  KEY idx_index_org_status (organisation_id, status),
  CONSTRAINT fk_index_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);

CREATE TABLE fingerprint_version (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  asset_id CHAR(36) NOT NULL,
  recording_document_id VARCHAR(64) NOT NULL,
  extractor_version VARCHAR(64) NOT NULL,
  profile_version VARCHAR(64) NOT NULL,
  state ENUM('received', 'validated', 'processing', 'indexed', 'rejected', 'suspended') NOT NULL,
  index_publication_id CHAR(36) NULL,
  landmark_object_key VARCHAR(512) NULL,
  landmark_count INT NULL,
  error_code VARCHAR(64) NULL,
  error_message VARCHAR(512) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_fp_recording (recording_document_id, updated_at),
  KEY idx_fp_state (organisation_id, state),
  CONSTRAINT fk_fp_asset FOREIGN KEY (asset_id) REFERENCES reference_asset (id),
  CONSTRAINT fk_fp_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id),
  CONSTRAINT fk_fp_index FOREIGN KEY (index_publication_id) REFERENCES index_publication (id)
);

CREATE TABLE recognition_scenario (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  name VARCHAR(128) NOT NULL,
  version INT NOT NULL,
  thresholds_json JSON NOT NULL,
  provisional TINYINT(1) NOT NULL DEFAULT 1,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_scenario_version (organisation_id, name, version),
  CONSTRAINT fk_scenario_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);

CREATE TABLE detection (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  scenario_id CHAR(36) NOT NULL,
  scenario_version INT NOT NULL,
  query_object_key VARCHAR(512) NULL,
  recording_document_id VARCHAR(64) NULL,
  decision ENUM('accepted', 'ambiguous', 'unknown', 'insufficient_signal') NOT NULL,
  score_value DECIMAL(12, 4) NULL,
  score_unit VARCHAR(64) NOT NULL,
  offset_ms INT NULL,
  query_start_ms INT NULL,
  query_end_ms INT NULL,
  engine_version VARCHAR(64) NOT NULL,
  index_version VARCHAR(64) NULL,
  parameters_json JSON NOT NULL,
  candidates_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_detection_org_created (organisation_id, created_at),
  CONSTRAINT fk_detection_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id),
  CONSTRAINT fk_detection_scenario FOREIGN KEY (scenario_id) REFERENCES recognition_scenario (id)
);

CREATE TABLE evaluation_dataset (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  name VARCHAR(128) NOT NULL,
  checksum_sha256 CHAR(64) NOT NULL,
  manifest_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_dataset_checksum (organisation_id, checksum_sha256),
  CONSTRAINT fk_dataset_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);

CREATE TABLE evaluation_run (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  dataset_id CHAR(36) NOT NULL,
  scenario_id CHAR(36) NOT NULL,
  scenario_version INT NOT NULL,
  index_version VARCHAR(64) NULL,
  engine_version VARCHAR(64) NOT NULL,
  status ENUM('pending', 'running', 'succeeded', 'failed') NOT NULL,
  metrics_json JSON NULL,
  error_message VARCHAR(512) NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_eval_org_created (organisation_id, created_at),
  CONSTRAINT fk_eval_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id),
  CONSTRAINT fk_eval_dataset FOREIGN KEY (dataset_id) REFERENCES evaluation_dataset (id),
  CONSTRAINT fk_eval_scenario FOREIGN KEY (scenario_id) REFERENCES recognition_scenario (id)
);

CREATE TABLE evaluation_item (
  id CHAR(36) PRIMARY KEY,
  run_id CHAR(36) NOT NULL,
  item_key VARCHAR(128) NOT NULL,
  label VARCHAR(32) NOT NULL,
  decision VARCHAR(32) NOT NULL,
  expected_recording_id VARCHAR(64) NULL,
  actual_recording_id VARCHAR(64) NULL,
  offset_error_ms INT NULL,
  latency_ms INT NOT NULL,
  CONSTRAINT fk_eval_item_run FOREIGN KEY (run_id) REFERENCES evaluation_run (id)
);

CREATE TABLE import_batch (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  status ENUM('accepted', 'processing', 'completed', 'completed_with_errors', 'failed') NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_import_idempotency (organisation_id, idempotency_key),
  CONSTRAINT fk_import_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);

CREATE TABLE import_item (
  id CHAR(36) PRIMARY KEY,
  batch_id CHAR(36) NOT NULL,
  item_key VARCHAR(128) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  object_key VARCHAR(512) NOT NULL,
  checksum_sha256 CHAR(64) NOT NULL,
  metadata_json JSON NOT NULL,
  status ENUM('pending', 'succeeded', 'failed') NOT NULL,
  error_code VARCHAR(64) NULL,
  error_message VARCHAR(512) NULL,
  recording_document_id VARCHAR(64) NULL,
  asset_id CHAR(36) NULL,
  reused TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT fk_import_item_batch FOREIGN KEY (batch_id) REFERENCES import_batch (id)
);

CREATE TABLE audit_event (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  actor_id CHAR(36) NULL,
  occurred_at DATETIME(3) NOT NULL,
  reason VARCHAR(512) NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  before_json JSON NULL,
  after_json JSON NULL,
  KEY idx_audit_org_time (organisation_id, occurred_at),
  CONSTRAINT fk_audit_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);

CREATE TABLE job (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  type VARCHAR(64) NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  payload_json JSON NOT NULL,
  status ENUM('pending', 'running', 'succeeded', 'failed') NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  available_at DATETIME(3) NOT NULL,
  result_json JSON NULL,
  error_message VARCHAR(512) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_job_idempotency (organisation_id, idempotency_key),
  KEY idx_job_pending (status, available_at),
  CONSTRAINT fk_job_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id)
);
