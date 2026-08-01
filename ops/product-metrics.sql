WITH clean_events AS (
  SELECT name, session_id, job_id, day FROM product_events WHERE is_qa = 0
),
job_depth AS (
  SELECT job_id,
    COUNT(DISTINCT CASE WHEN name = 'job_opened' THEN session_id END) AS viewers,
    COUNT(DISTINCT CASE WHEN name = 'source_opened' THEN session_id END) AS source_users
  FROM clean_events WHERE job_id IS NOT NULL GROUP BY job_id
),
continuity AS (
  SELECT job_id,
    MIN(CASE WHEN name = 'job_created' THEN day END) AS created_day,
    MAX(CASE WHEN name = 'job_updated' THEN day END) AS updated_day
  FROM clean_events WHERE job_id IS NOT NULL GROUP BY job_id
),
funnel AS (
  SELECT
    COUNT(DISTINCT CASE WHEN name = 'visited' THEN session_id END) AS visitors,
    COUNT(DISTINCT CASE WHEN name = 'directory_searched' THEN session_id END) AS searchers,
    COUNT(DISTINCT CASE WHEN name = 'job_created' THEN session_id END) AS creators,
    COUNT(DISTINCT CASE WHEN name = 'job_opened' THEN session_id END) AS viewers,
    COUNT(DISTINCT CASE WHEN name = 'source_opened' THEN session_id END) AS source_users,
    COUNT(DISTINCT CASE WHEN name = 'job_updated' THEN session_id END) AS editors,
    COUNT(DISTINCT CASE WHEN name = 'job_closed' THEN session_id END) AS closers,
    COUNT(DISTINCT CASE WHEN name = 'returned' THEN session_id END) AS returned,
    COUNT(DISTINCT CASE WHEN name = 'job_reported' THEN session_id END) AS reporters,
    COUNT(DISTINCT CASE WHEN name = 'job_deleted' THEN session_id END) AS deleters
  FROM clean_events
)
SELECT funnel.*,
  (SELECT COUNT(*) FROM jobs WHERE status = 'active' AND deadline >= date('now')) AS active_jobs,
  (SELECT COUNT(*) FROM jobs WHERE status = 'closed') AS closed_jobs,
  (SELECT COUNT(*) FROM jobs WHERE status = 'hidden') AS hidden_jobs,
  (SELECT COUNT(*) FROM job_depth WHERE viewers >= 3) AS jobs_with_three_viewers,
  (SELECT COUNT(*) FROM job_depth WHERE source_users >= 2) AS jobs_with_two_source_users,
  (SELECT COUNT(*) FROM job_depth WHERE viewers >= 3 AND source_users >= 2) AS qualified_jobs,
  (SELECT COUNT(*) FROM continuity WHERE created_day IS NOT NULL AND updated_day > created_day) AS jobs_updated_later
FROM funnel;
