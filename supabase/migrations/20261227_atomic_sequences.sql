-- Atomic PostgreSQL sequence for concurrent grievance ID generation (FIND-01)
CREATE SEQUENCE IF NOT EXISTS grievance_id_seq START WITH 801;

SELECT setval(
  'grievance_id_seq',
  GREATEST(
    COALESCE(
      (SELECT MAX(NULLIF(regexp_replace(grievance_id, '[^0-9]', '', 'g'), '')::bigint) FROM grievances),
      800
    ),
    800
  ),
  true
);
