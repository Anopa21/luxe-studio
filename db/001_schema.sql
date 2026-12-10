-- LUXE STUDIO / Luxe AI: initial schema (sample demo data only)

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  email text not null unique
    check (email = lower(email) and char_length(email) <= 254),
  phone text not null check (char_length(phone) between 6 and 20),
  created_at timestamptz not null default now()
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default ('LX-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  customer_id uuid not null references public.customers (id) on delete restrict,
  service_id text not null check (service_id ~ '^[a-z0-9-]+$'),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  duration_min integer not null check (duration_min > 0),
  price numeric(10, 2) not null check (price >= 0),
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  source text not null default 'web' check (source in ('web', 'voice', 'phone', 'admin')),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check (ends_at > starts_at),
  constraint no_double_booking
    exclude using gist (tstzrange(starts_at, ends_at) with &&)
    where (status = 'confirmed')
);

create index appointments_starts_at_idx on public.appointments (starts_at);
create index appointments_customer_idx on public.appointments (customer_id);

-- Security: no public access. Only the server (secret key / service_role) can use these tables.
alter table public.customers enable row level security;
alter table public.appointments enable row level security;

revoke all on table public.customers, public.appointments from anon, authenticated;
grant select, insert, update, delete
  on table public.customers, public.appointments to service_role;