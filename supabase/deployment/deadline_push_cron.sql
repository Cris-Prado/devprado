-- Supply the full deployment URL in the Vault entry deadline_push_url before running this script.
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select from vault.secrets where name = 'deadline_push_url') then
    raise exception 'The deadline_push_url secret is missing from Vault';
  end if;
  if not exists (select from vault.secrets where name = 'deadline_push_job_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'deadline_push_job_secret');
  end if;
end
$$;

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
