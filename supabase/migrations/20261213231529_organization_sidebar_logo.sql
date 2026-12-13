alter table public.organizations add column logo_data text
  constraint organizations_logo_format check (
    logo_data is null or (
      octet_length(logo_data) <= 65536 and
      logo_data ~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$'
    )
  );
grant select (logo_data), update (logo_data) on public.organizations to authenticated;
