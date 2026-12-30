-- Reversible Rollback for AI Image Detection Module Migration
DROP TABLE IF EXISTS image_audit_logs;
DROP TABLE IF EXISTS image_detections;
DROP TABLE IF EXISTS complaint_images;
