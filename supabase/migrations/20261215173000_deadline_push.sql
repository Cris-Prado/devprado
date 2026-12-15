create table public.deadline_push_config (
  id boolean primary key default true check (id),
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{87}$')
);
alter table public.deadline_push_config enable row level security;

create table public.deadline_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  endpoint text unique not null check (length(endpoint) between 20 and 2048),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_key text not null check (auth_key ~ '^[A-Za-z0-9_-]{22}$'),
  timezone text not null,
  enabled_at timestamptz not null default now()
);
alter table public.deadline_push_devices enable row level security;
create index on public.deadline_push_devices (session_id);
create index on public.deadline_push_devices (user_id);

create table public.deadline_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.deadline_push_devices(id) on delete cascade,
  source text not null,
  item_id text not null,
  due_at timestamptz not null,
  retry_at timestamptz not null,
  attempts integer not null default 1,
  sent_at timestamptz,
  constraint deadline_push_once unique (device_id, source, item_id, due_at)
);
alter table public.deadline_push_deliveries enable row level security;
create index on public.deadline_push_deliveries (retry_at);
revoke all on public.deadline_push_config, public.deadline_push_devices, public.deadline_push_deliveries from public, anon, authenticated;

create function public.deadline_push_public_key() returns text
language sql stable security definer set search_path = ''
as $$ select public_key from public.deadline_push_config where id and auth.uid() is not null $$;

create function public.deadline_device_enabled(p_endpoint text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.deadline_push_devices
    where endpoint = p_endpoint and user_id = auth.uid()
      and session_id = (auth.jwt()->>'session_id')::uuid
  )
$$;

create function public.enable_deadline_device(p_endpoint text, p_p256dh text, p_auth_key text, p_timezone text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  active_session uuid := (auth.jwt()->>'session_id')::uuid;
begin
  if auth.uid() is null or not exists (
    select from auth.sessions where id = active_session and user_id = auth.uid()
  ) then raise insufficient_privilege; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Invalid timezone';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/' then
    raise exception 'Unsupported push endpoint';
  end if;
  insert into public.deadline_push_devices as device (user_id, session_id, endpoint, p256dh, auth_key, timezone)
    values (auth.uid(), active_session, p_endpoint, p_p256dh, p_auth_key, p_timezone)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, session_id = excluded.session_id, timezone = excluded.timezone,
        enabled_at = case when device.user_id = excluded.user_id and device.session_id = excluded.session_id
                          then device.enabled_at else statement_timestamp() end
    where device.p256dh = excluded.p256dh and device.auth_key = excluded.auth_key;
  if not found then raise insufficient_privilege; end if;
end
$$;

create function public.disable_deadline_device(p_endpoint text) returns void
language sql security definer set search_path = ''
as $$
  delete from public.deadline_push_devices
  where endpoint = p_endpoint and user_id = auth.uid() and session_id = (auth.jwt()->>'session_id')::uuid
$$;

revoke execute on function public.deadline_push_public_key(), public.deadline_device_enabled(text),
  public.enable_deadline_device(text,text,text,text), public.disable_deadline_device(text) from public, anon;
grant execute on function public.deadline_push_public_key(), public.deadline_device_enabled(text),
  public.enable_deadline_device(text,text,text,text), public.disable_deadline_device(text) to authenticated;

create function public.deadline_push_due(p_date text, p_time text, p_absolute text, p_zone text)
returns timestamptz language plpgsql stable set search_path = ''
as $$
begin
  if nullif(p_absolute, '') is not null then
    return p_absolute::timestamptz;
  end if;
  if nullif(p_date, '') is null then return null; end if;
  return (p_date::date + coalesce(nullif(p_time, ''), '23:59:59.999')::time) at time zone p_zone;
exception when invalid_datetime_format or datetime_field_overflow or invalid_time_zone_displacement_value then
  return null;
end
$$;
revoke execute on function public.deadline_push_due(text,text,text,text) from public, anon, authenticated;
grant execute on function public.deadline_push_due(text,text,text,text) to service_role;

create function public.claim_deadline_push_deliveries()
returns table(delivery_id uuid, device_id uuid, endpoint text, p256dh text, auth_key text, source text)
language sql security definer set search_path = ''
as $$
  with purged as (
    delete from public.deadline_push_deliveries where retry_at < now() - interval '2 days'
  ), candidates as (
    select distinct d.id as device_id, kinds.source, item->>'id' as item_id, due.at
    from public.deadline_push_devices d
    join auth.sessions s on s.id = d.session_id and s.user_id = d.user_id
    join lateral (
      select m.organization_id
      from public.organization_members m
      where m.user_id = d.user_id
      order by m.created_at, m.organization_id
      limit 1
    ) membership on true
    cross join (values ('agenda','devprado-agenda'), ('kanban','devprado-tarefas'), ('chamados','devprado-chamados')) kinds(source, data_key)
    join public.workspace_data content on content.organization_id = membership.organization_id and content.data_key = kinds.data_key
    left join public.workspace_data prefs on prefs.organization_id is null and prefs.user_id = d.user_id
      and prefs.data_key = 'devprado-preferences:' || d.user_id
    left join public.workspace_data board on kinds.source = 'kanban'
      and board.organization_id = membership.organization_id and board.data_key = 'devprado-kanban'
    cross join lateral jsonb_array_elements(case when jsonb_typeof(content.data) = 'array' then content.data else '[]' end) item
    cross join lateral (select case kinds.source
      when 'agenda' then public.deadline_push_due(item->>'data', item->>'hora', null, d.timezone)
      when 'kanban' then public.deadline_push_due(item->>'dataTermino', null, null, d.timezone)
      else public.deadline_push_due(item->>'agendadoPara', null, item->>'prazo', d.timezone)
    end as at) due
    where (s.not_after is null or s.not_after > now())
      and coalesce(prefs.data->'notifications'->>kinds.source, 'true') <> 'false'
      and due.at >= greatest(d.enabled_at, now() - interval '24 hours') and due.at <= now()
      and nullif(item->>'id', '') is not null
      and case kinds.source
        when 'agenda' then coalesce(item->>'feito', 'false') <> 'true'
        when 'kanban' then nullif(item->>'concluidaEm', '') is null
          and not exists (
            select from jsonb_array_elements(case when jsonb_typeof(board.data->'columns') = 'array'
              then board.data->'columns' else '[]' end) col
            where col->>'id' = coalesce(board.data->'positions'->>(item->>'id'), board.data->'columns'->0->>'id')
              and (col->>'id' = 'done' or lower(col->>'name') ~ '^conclu[íi]d[oa]s?$')
          )
        else case when nullif(item->>'phase', '') is not null
          then item->>'phase' not in ('resolved','cancelled')
          else coalesce(item->>'status', '') not in ('Resolvido','Fechado','Cancelado') end
      end
  ), claimed as (
    insert into public.deadline_push_deliveries as delivery (device_id, source, item_id, due_at, retry_at)
    select c.device_id, c.source, c.item_id, c.at, now() + interval '5 minutes'
    from candidates c
    where not exists (
      select from public.deadline_push_deliveries existing
      where existing.device_id = c.device_id and existing.source = c.source
        and existing.item_id = c.item_id and existing.due_at = c.at
        and (existing.sent_at is not null or existing.retry_at > now() or existing.attempts >= 4)
    )
    order by c.at, c.device_id, c.source, c.item_id limit 40
    on conflict on constraint deadline_push_once do update
      set retry_at = now() + interval '5 minutes', attempts = delivery.attempts + 1
      where delivery.sent_at is null and delivery.retry_at <= now() and delivery.attempts < 4
    returning delivery.id, delivery.device_id, delivery.source
  )
  select c.id, c.device_id, d.endpoint, d.p256dh, d.auth_key, c.source
  from claimed c join public.deadline_push_devices d on d.id = c.device_id
$$;

create function public.finish_deadline_push_delivery(p_delivery_id uuid, p_device_id uuid, p_delivered boolean, p_expired boolean)
returns void language plpgsql set search_path = ''
as $$
begin
  if p_expired then
    delete from public.deadline_push_devices where id = p_device_id;
  elsif p_delivered then
    update public.deadline_push_deliveries set sent_at = now() where id = p_delivery_id and device_id = p_device_id;
  end if;
end
$$;

revoke execute on function public.claim_deadline_push_deliveries(),
  public.finish_deadline_push_delivery(uuid,uuid,boolean,boolean) from public, anon, authenticated;
grant execute on function public.claim_deadline_push_deliveries(),
  public.finish_deadline_push_delivery(uuid,uuid,boolean,boolean) to service_role;
grant select, delete on public.deadline_push_devices to service_role;
grant select, insert, update, delete on public.deadline_push_deliveries to service_role;
