CREATE TABLE IF NOT EXISTS monitoring_connections (
 connection_id VARCHAR(150) NOT NULL,
 instance_id VARCHAR(150) NOT NULL,
 attempt_id VARCHAR(150) NOT NULL,
 last_heartbeat_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 disconnected_at DATETIME(3) NULL,
 PRIMARY KEY(connection_id,attempt_id),
 INDEX attempt_presence(attempt_id,instance_id,last_heartbeat_at),
 FOREIGN KEY(attempt_id) REFERENCES student_attempts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
