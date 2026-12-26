CREATE TABLE coverage_interval (
  id CHAR(36) PRIMARY KEY,
  organisation_id CHAR(36) NOT NULL,
  source_id CHAR(36) NOT NULL,
  started_at DATETIME(3) NOT NULL,
  ended_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_coverage_interval_source (source_id, started_at),
  KEY idx_coverage_interval_org (organisation_id, started_at),
  CONSTRAINT fk_coverage_interval_org FOREIGN KEY (organisation_id) REFERENCES organisation_ref (id),
  CONSTRAINT fk_coverage_interval_source FOREIGN KEY (source_id) REFERENCES monitor_source (id)
);
