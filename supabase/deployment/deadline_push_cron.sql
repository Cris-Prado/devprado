-- Run after configuring the function and the secrets in Vault.
-- deadline_push_url is the complete Edge Function URL.
-- deadline_push_job_secret must match DEADLINE_JOB_SECRET in the Edge Function.
select cron.schedule('devprado-deadline-push', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'deadline_push_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-devprado-job', (select decrypted_secret from vault.decrypted_secrets where name = 'deadline_push_job_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 12000
  )
$job$);
