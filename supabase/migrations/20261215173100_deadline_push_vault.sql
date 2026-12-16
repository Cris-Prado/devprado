create function public.deadline_push_signing_keys(
  p_job_secret text,
  p_public_key text default null,
  p_private_key text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  job_secret text;
  signing_public_key text;
  signing_private_key text;
begin
  select decrypted_secret into job_secret from vault.decrypted_secrets
    where name = 'deadline_push_job_secret';
  if job_secret is null or p_job_secret is distinct from job_secret then
    return null;
  end if;

  if p_private_key is not null or p_public_key is not null then
    if p_public_key is null or p_public_key !~ '^[A-Za-z0-9_-]{87}$'
      or p_private_key is null or p_private_key !~ '^[A-Za-z0-9_-]{43}$' then
      raise exception 'Invalid signing keys';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(20261215, 173001);
  end if;

  select
    (select public_key from public.deadline_push_config where id),
    (select decrypted_secret from vault.decrypted_secrets where name = 'deadline_push_vapid_private_key')
  into signing_public_key, signing_private_key;

  if (signing_public_key is null) <> (signing_private_key is null) then
    raise exception 'Incomplete deadline push signing configuration';
  end if;

  if signing_public_key is null and p_public_key is not null then
    perform vault.create_secret(p_private_key, 'deadline_push_vapid_private_key');
    insert into public.deadline_push_config (id, public_key) values (true, p_public_key);
    signing_public_key := p_public_key;
    signing_private_key := p_private_key;
  end if;

  return jsonb_build_object('public_key', signing_public_key, 'private_key', signing_private_key);
end;
$$;

revoke execute on function public.deadline_push_signing_keys(text,text,text) from public, anon, authenticated;
grant execute on function public.deadline_push_signing_keys(text,text,text) to service_role;
