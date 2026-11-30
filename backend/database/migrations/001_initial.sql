CREATE TABLE IF NOT EXISTS users (
 id VARCHAR(150) PRIMARY KEY, first_name VARCHAR(60) NOT NULL, last_name VARCHAR(60) NOT NULL,
 email VARCHAR(254) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
 role ENUM('Teacher','Student') NOT NULL, status ENUM('Active','Disabled') NOT NULL DEFAULT 'Active',
 email_verified_at DATETIME(3) NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS teacher_profiles (
 user_id VARCHAR(150) PRIMARY KEY, school VARCHAR(120) NOT NULL, academic_position VARCHAR(80) NULL, department VARCHAR(120) NULL, display_name VARCHAR(80) NULL, profile_image MEDIUMTEXT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS student_profiles (
 user_id VARCHAR(150) PRIMARY KEY, student_number VARCHAR(150) NOT NULL UNIQUE, section VARCHAR(150) NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS auth_sessions (
 id VARCHAR(150) PRIMARY KEY, user_id VARCHAR(150) NOT NULL, token_hash CHAR(64) NOT NULL UNIQUE,
 expires_at DATETIME(3) NOT NULL, last_seen_at DATETIME(3) NOT NULL, revoked_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT, INDEX auth_user(user_id,revoked_at), INDEX auth_expiry(expires_at)
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS account_tokens (
 id VARCHAR(150) PRIMARY KEY, user_id VARCHAR(150) NOT NULL, purpose ENUM('EmailVerification','PasswordReset') NOT NULL,
 token_hash CHAR(64) NOT NULL UNIQUE, expires_at DATETIME(3) NOT NULL, used_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS classes (
 id VARCHAR(150) PRIMARY KEY, teacher_id VARCHAR(150) NOT NULL, name VARCHAR(120) NOT NULL, section VARCHAR(150) NOT NULL,
 academic_term VARCHAR(100) NULL, description TEXT NULL, archived_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY class_teacher(id,teacher_id), INDEX class_owner(teacher_id,archived_at), FOREIGN KEY(teacher_id) REFERENCES teacher_profiles(user_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS class_enrollments (
 id VARCHAR(150) PRIMARY KEY, class_id VARCHAR(150) NOT NULL, student_id VARCHAR(150) NOT NULL, status ENUM('Active','Removed') NOT NULL DEFAULT 'Active',
 enrolled_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), removed_at DATETIME(3) NULL,
 UNIQUE KEY enrollment_once(class_id,student_id), INDEX student_enrollment(student_id,status),
 FOREIGN KEY(class_id) REFERENCES classes(id) ON DELETE RESTRICT, FOREIGN KEY(student_id) REFERENCES student_profiles(user_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS examinations (
 id VARCHAR(150) PRIMARY KEY, teacher_id VARCHAR(150) NOT NULL, class_id VARCHAR(150) NOT NULL, title VARCHAR(140) NOT NULL,
 code VARCHAR(24) NOT NULL UNIQUE, form_url VARCHAR(2048) NOT NULL, schedule DATETIME(3) NOT NULL, duration SMALLINT UNSIGNED NOT NULL,
 status ENUM('Scheduled','In Progress','Completed','Cancelled') NOT NULL DEFAULT 'Scheduled', completed_at DATETIME(3) NULL, archived_at DATETIME(3) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY exam_teacher(id,teacher_id), INDEX teacher_exams(teacher_id,status,schedule),
 FOREIGN KEY(class_id,teacher_id) REFERENCES classes(id,teacher_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS examination_assignments (
 id VARCHAR(150) PRIMARY KEY, exam_id VARCHAR(150) NOT NULL, student_id VARCHAR(150) NOT NULL, status ENUM('Assigned','Revoked') NOT NULL DEFAULT 'Assigned',
 assigned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), revoked_at DATETIME(3) NULL,
 UNIQUE KEY assignment_once(exam_id,student_id), INDEX student_assignments(student_id,status),
 FOREIGN KEY(exam_id) REFERENCES examinations(id) ON DELETE RESTRICT, FOREIGN KEY(student_id) REFERENCES student_profiles(user_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS monitoring_sessions (
 id VARCHAR(150) PRIMARY KEY, exam_id VARCHAR(150) NOT NULL, teacher_id VARCHAR(150) NOT NULL, status ENUM('Active','Ended') NOT NULL DEFAULT 'Active',
 started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), ended_at DATETIME(3) NULL, metadata JSON NULL,
 active_exam_id VARCHAR(150) GENERATED ALWAYS AS (CASE WHEN status='Active' THEN exam_id ELSE NULL END) STORED,
 UNIQUE KEY one_active_session(active_exam_id), UNIQUE KEY session_exam(id,exam_id), INDEX exam_sessions(exam_id,started_at),
 FOREIGN KEY(exam_id,teacher_id) REFERENCES examinations(id,teacher_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS student_attempts (
 id VARCHAR(150) PRIMARY KEY, exam_id VARCHAR(150) NOT NULL, student_id VARCHAR(150) NOT NULL, session_id VARCHAR(150) NOT NULL,
 status ENUM('Active','Completed','Interrupted','Ended') NOT NULL DEFAULT 'Active', started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), ended_at DATETIME(3) NULL,
 consent_version VARCHAR(20) NOT NULL, consented_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), completion_source VARCHAR(40) NULL,
 UNIQUE KEY no_retakes(exam_id,student_id), UNIQUE KEY attempt_relations(id,exam_id,student_id,session_id), UNIQUE KEY attempt_identity(id,exam_id,student_id), INDEX student_attempt_history(student_id,started_at), INDEX session_attempts(session_id,status),
 FOREIGN KEY(exam_id,student_id) REFERENCES examination_assignments(exam_id,student_id) ON DELETE RESTRICT,
 FOREIGN KEY(session_id,exam_id) REFERENCES monitoring_sessions(id,exam_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS monitoring_events (
 id VARCHAR(150) PRIMARY KEY, attempt_id VARCHAR(150) NOT NULL, session_id VARCHAR(150) NOT NULL, exam_id VARCHAR(150) NOT NULL, student_id VARCHAR(150) NOT NULL,
 type VARCHAR(80) NOT NULL, at DATETIME(3) NOT NULL, client_recorded_at VARCHAR(64) NOT NULL, received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), metadata JSON NULL,
 source ENUM('student-extension','server') NOT NULL, payload_hash CHAR(64) NOT NULL,
 INDEX exam_events(exam_id,at), INDEX event_type_history(exam_id,type,at), INDEX student_events(student_id,at), INDEX attempt_events(attempt_id,at),
 FOREIGN KEY(attempt_id,exam_id,student_id,session_id) REFERENCES student_attempts(id,exam_id,student_id,session_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS submission_records (
 id VARCHAR(150) PRIMARY KEY, exam_id VARCHAR(150) NOT NULL, student_id VARCHAR(150) NOT NULL, attempt_id VARCHAR(150) NULL,
 reference VARCHAR(255) NOT NULL, submitted_at DATETIME(3) NOT NULL, verification_status ENUM('Unverified','Verified') NOT NULL DEFAULT 'Unverified', verification_source ENUM('google-forms','google-sheets') NULL,
 UNIQUE KEY submission_reference(exam_id,reference), FOREIGN KEY(exam_id,student_id) REFERENCES examination_assignments(exam_id,student_id) ON DELETE RESTRICT,
 FOREIGN KEY(attempt_id,exam_id,student_id) REFERENCES student_attempts(id,exam_id,student_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
-- statement
CREATE TABLE IF NOT EXISTS notifications (
 id VARCHAR(150) PRIMARY KEY, recipient_user_id VARCHAR(150) NOT NULL, exam_id VARCHAR(150) NULL, type VARCHAR(80) NOT NULL, message VARCHAR(500) NOT NULL,
 read_at DATETIME(3) NULL, cleared_at DATETIME(3) NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX recipient_notifications(recipient_user_id,cleared_at,created_at), FOREIGN KEY(recipient_user_id) REFERENCES users(id) ON DELETE RESTRICT,
 FOREIGN KEY(exam_id) REFERENCES examinations(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
