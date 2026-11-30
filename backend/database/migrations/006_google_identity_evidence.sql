ALTER TABLE google_exam_forms ADD COLUMN verified_from DATETIME(3) NULL;
-- statement
CREATE TABLE google_identity_verifications (
 user_id VARCHAR(150) PRIMARY KEY,
 google_sub VARCHAR(255) NOT NULL,
 email VARCHAR(254) NOT NULL,
 verified_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(user_id) REFERENCES student_profiles(user_id) ON DELETE RESTRICT
) ENGINE=InnoDB;
