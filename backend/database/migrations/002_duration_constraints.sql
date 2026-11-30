-- MySQL 8.0.13-compatible bounds: do not depend on CHECK enforcement introduced later.
DROP TRIGGER IF EXISTS ewatch_duration_insert;
-- statement
CREATE TRIGGER ewatch_duration_insert BEFORE INSERT ON examinations FOR EACH ROW
BEGIN
 IF NEW.duration < 1 OR NEW.duration > 480 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Examination duration must be 1 to 480 minutes'; END IF;
END;
-- statement
DROP TRIGGER IF EXISTS ewatch_duration_update;
-- statement
CREATE TRIGGER ewatch_duration_update BEFORE UPDATE ON examinations FOR EACH ROW
BEGIN
 IF NEW.duration < 1 OR NEW.duration > 480 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Examination duration must be 1 to 480 minutes'; END IF;
END;
