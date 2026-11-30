CREATE TABLE google_connections (
 teacher_id VARCHAR(150) PRIMARY KEY,
 google_sub VARCHAR(255) NULL, email VARCHAR(254) NULL,
 access_cipher TEXT NULL, refresh_cipher TEXT NULL, expires_at DATETIME(3) NULL,
 scopes TEXT NULL, status ENUM('Connected','Disconnected','Revoked','Error') NOT NULL DEFAULT 'Disconnected',
 generation CHAR(36) NOT NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(teacher_id) REFERENCES teacher_profiles(user_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE google_oauth_flows (
 state_hash CHAR(64) PRIMARY KEY, user_id VARCHAR(150) NOT NULL, session_id VARCHAR(150) NOT NULL,
 role ENUM('Teacher','Student') NOT NULL, browser_hash CHAR(64) NOT NULL, verifier_cipher TEXT NULL,
 allow_replace BOOLEAN NOT NULL DEFAULT FALSE, expires_at DATETIME(3) NOT NULL, consumed_at DATETIME(3) NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT,
 FOREIGN KEY(session_id) REFERENCES auth_sessions(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE google_exam_forms (
 id VARCHAR(150) PRIMARY KEY, exam_id VARCHAR(150) NOT NULL, teacher_id VARCHAR(150) NOT NULL,
 generation CHAR(36) NOT NULL, form_id VARCHAR(255) NOT NULL, exam_url TEXT NOT NULL,
 responder_uri TEXT NOT NULL, title VARCHAR(255) NOT NULL, email_collection VARCHAR(50) NOT NULL,
 linked_sheet_id VARCHAR(255) NULL, checked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 last_success_at DATETIME(3) NULL, last_sync_at DATETIME(3) NULL, last_error VARCHAR(60) NULL,
 watermark VARCHAR(64) NULL, sync_lease CHAR(36) NULL, lease_until DATETIME(3) NULL,
 UNIQUE KEY form_exam(exam_id), UNIQUE KEY single_exam_per_form(form_id),
 FOREIGN KEY(exam_id,teacher_id) REFERENCES examinations(id,teacher_id) ON DELETE RESTRICT,
 FOREIGN KEY(teacher_id) REFERENCES google_connections(teacher_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE google_form_responses (
 id VARCHAR(150) PRIMARY KEY, link_id VARCHAR(150) NOT NULL, response_id VARCHAR(255) NOT NULL,
 version_hash CHAR(64) NOT NULL, respondent_cipher TEXT NULL,
 created_time VARCHAR(64) NOT NULL, submitted_time VARCHAR(64) NOT NULL,
 submitted_at DATETIME(3) NOT NULL, retrieved_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 email_collection VARCHAR(50) NOT NULL,
 match_status ENUM('Verified','Unmatched','Ambiguous','Unverifiable','OutsideWindow','UnverifiedAccount') NOT NULL,
 reason VARCHAR(100) NOT NULL, student_id VARCHAR(150) NULL, attempt_id VARCHAR(150) NULL,
 UNIQUE KEY response_version(link_id,response_id,version_hash),
 INDEX matched_submissions(link_id,student_id,match_status),
 FOREIGN KEY(link_id) REFERENCES google_exam_forms(id) ON DELETE RESTRICT,
 FOREIGN KEY(student_id) REFERENCES student_profiles(user_id) ON DELETE RESTRICT,
 FOREIGN KEY(attempt_id) REFERENCES student_attempts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE google_sync_runs (
 id VARCHAR(150) PRIMARY KEY, link_id VARCHAR(150) NOT NULL,
 started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), finished_at DATETIME(3) NULL,
 status ENUM('Running','Success','Failed') NOT NULL, full_scan BOOLEAN NOT NULL,
 responses_seen INT NOT NULL DEFAULT 0, versions_added INT NOT NULL DEFAULT 0,
 error_code VARCHAR(60) NULL,
 INDEX sync_history(link_id,started_at),
 FOREIGN KEY(link_id) REFERENCES google_exam_forms(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
