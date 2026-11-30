CREATE TABLE submission_declarations (
 id VARCHAR(150) PRIMARY KEY,
 student_id VARCHAR(150) NOT NULL,
 exam_id VARCHAR(150) NOT NULL,
 attempt_id VARCHAR(150) NOT NULL,
 declared_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 client_recorded_at VARCHAR(64) NULL,
 source ENUM('STUDENT_SELF_REPORTED') NOT NULL DEFAULT 'STUDENT_SELF_REPORTED',
 status ENUM('Declared') NOT NULL DEFAULT 'Declared',
 UNIQUE KEY declaration_attempt(attempt_id),
 UNIQUE KEY declaration_student_exam(exam_id,student_id),
 FOREIGN KEY(attempt_id,exam_id,student_id) REFERENCES student_attempts(id,exam_id,student_id) ON DELETE RESTRICT,
 INDEX examination_declarations(exam_id,declared_at)
) ENGINE=InnoDB;
