ALTER TABLE monitoring_connections
 ADD COLUMN tab_active BOOLEAN NULL,
 ADD COLUMN window_focused BOOLEAN NULL,
 ADD COLUMN activity_observed_at DATETIME(3) NULL;
