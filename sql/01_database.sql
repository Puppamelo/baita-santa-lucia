-- =====================================================================
--  BAITA SANTA LUCIA - Prenotazioni tavoli
--  Da eseguire UNA VOLTA in Supabase: SQL Editor -> New query -> incolla tutto -> Run
-- =====================================================================

-- ---------- PROFILI (utenti dell'app) --------------------------------
create table if not exists public.profili (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null,
  email      text,
  ruolo      text not null default 'utente' check (ruolo in ('admin','utente')),
  stato      text not null default 'in_attesa' check (stato in ('in_attesa','attivo','disattivato')),
  creato_il  timestamptz not null default now()
);

-- ---------- ASSETTO DEI TAVOLI (diviso / unito) per giorno e servizio --
create table if not exists public.assetti (
  data          date not null,
  servizio      text not null check (servizio in ('pranzo','cena')),
  gruppo        text not null,
  valore        jsonb not null default '{}'::jsonb,
  modificato_da uuid,
  modificato_il timestamptz not null default now(),
  primary key (data, servizio, gruppo)
);

-- ---------- PRENOTAZIONI ---------------------------------------------
create table if not exists public.prenotazioni (
  id            uuid primary key default gen_random_uuid(),
  data          date not null,
  servizio      text not null check (servizio in ('pranzo','cena')),
  tavolo        text not null,
  nome          text not null,
  telefono      text,
  ospiti        int  not null default 2 check (ospiti between 1 and 500),
  seggioloni    int  not null default 0 check (seggioloni between 0 and 50),
  orario        text,
  note          text,
  arrivato_il   timestamptz,
  creato_da     uuid,
  creato_il     timestamptz not null default now(),
  modificato_da uuid,
  modificato_il timestamptz
);
alter table public.prenotazioni add column if not exists arrivato_il timestamptz;
create index if not exists prenotazioni_giorno on public.prenotazioni (data, servizio);

-- ---------- AGENDA (prenotazioni lontane / note) -----------------------
create table if not exists public.agenda (
  id            uuid primary key default gen_random_uuid(),
  data          date not null,
  servizio      text check (servizio in ('pranzo','cena')),
  nome          text not null,
  telefono      text,
  ospiti        int check (ospiti between 1 and 500),
  orario        text,
  note          text,
  creato_da     uuid,
  creato_il     timestamptz not null default now(),
  modificato_da uuid,
  modificato_il timestamptz
);
create index if not exists agenda_data on public.agenda (data);

-- ---------- STORICO (chi ha fatto cosa) --------------------------------
create table if not exists public.storico (
  id          bigserial primary key,
  quando      timestamptz not null default now(),
  utente      uuid,
  utente_nome text,
  azione      text not null,          -- inserita / modificata / cancellata
  tabella     text not null,
  record_id   text,
  prima       jsonb,
  dopo        jsonb
);
create index if not exists storico_quando on public.storico (quando desc);

-- ---------- FUNZIONI DI CONTROLLO --------------------------------------
create or replace function public.sono_attivo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profili where id = auth.uid() and stato = 'attivo');
$$;

create or replace function public.sono_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profili where id = auth.uid() and stato = 'attivo' and ruolo = 'admin');
$$;

-- ---------- REGISTRAZIONE: crea il profilo -----------------------------
-- Il PRIMO che si registra diventa admin attivo. Tutti gli altri restano
-- "in attesa" finché un admin non li approva dall'app.
create or replace function public.crea_profilo() returns trigger
language plpgsql security definer set search_path = public as $$
declare primo boolean;
begin
  select not exists (select 1 from profili) into primo;
  insert into profili (id, nome, email, ruolo, stato)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'nome'), ''), split_part(new.email, '@', 1)),
    new.email,
    case when primo then 'admin' else 'utente' end,
    case when primo then 'attivo' else 'in_attesa' end
  );
  return new;
end $$;

drop trigger if exists dopo_registrazione on auth.users;
create trigger dopo_registrazione after insert on auth.users
  for each row execute function public.crea_profilo();

-- ---------- CHI HA SCRITTO / MODIFICATO (non falsificabile) ------------
create or replace function public.firma_record() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.creato_da := auth.uid();
    new.creato_il := now();
    new.modificato_da := null;
    new.modificato_il := null;
  else
    new.creato_da := old.creato_da;
    new.creato_il := old.creato_il;
    new.modificato_da := auth.uid();
    new.modificato_il := now();
  end if;
  return new;
end $$;

drop trigger if exists firma on public.prenotazioni;
create trigger firma before insert or update on public.prenotazioni
  for each row execute function public.firma_record();
drop trigger if exists firma on public.agenda;
create trigger firma before insert or update on public.agenda
  for each row execute function public.firma_record();

create or replace function public.firma_assetto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.modificato_da := auth.uid();
  new.modificato_il := now();
  return new;
end $$;
drop trigger if exists firma on public.assetti;
create trigger firma before insert or update on public.assetti
  for each row execute function public.firma_assetto();

-- ---------- STORICO AUTOMATICO -----------------------------------------
create or replace function public.registra_storico() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n text;
  rid text;
  r jsonb;
begin
  select nome into n from profili where id = auth.uid();
  if tg_op = 'DELETE' then r := to_jsonb(old); else r := to_jsonb(new); end if;
  if tg_table_name = 'assetti' then
    rid := (r->>'data') || ' ' || (r->>'servizio') || ' ' || (r->>'gruppo');
  else
    rid := r->>'id';
  end if;
  if tg_op = 'DELETE' then
    insert into storico (utente, utente_nome, azione, tabella, record_id, prima, dopo)
    values (auth.uid(), n, 'cancellata', tg_table_name, rid, to_jsonb(old), null);
    return old;
  elsif tg_op = 'INSERT' then
    insert into storico (utente, utente_nome, azione, tabella, record_id, prima, dopo)
    values (auth.uid(), n, 'inserita', tg_table_name, rid, null, to_jsonb(new));
  else
    insert into storico (utente, utente_nome, azione, tabella, record_id, prima, dopo)
    values (auth.uid(), n, 'modificata', tg_table_name, rid, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end $$;

drop trigger if exists storico on public.prenotazioni;
create trigger storico after insert or update or delete on public.prenotazioni
  for each row execute function public.registra_storico();
drop trigger if exists storico on public.agenda;
create trigger storico after insert or update or delete on public.agenda
  for each row execute function public.registra_storico();
drop trigger if exists storico on public.assetti;
create trigger storico after insert or update or delete on public.assetti
  for each row execute function public.registra_storico();
drop trigger if exists storico on public.profili;
create trigger storico after update on public.profili
  for each row execute function public.registra_storico();

-- ---------- SICUREZZA (RLS) --------------------------------------------
alter table public.profili      enable row level security;
alter table public.assetti      enable row level security;
alter table public.prenotazioni enable row level security;
alter table public.agenda       enable row level security;
alter table public.storico      enable row level security;

drop policy if exists "leggi profili" on public.profili;
create policy "leggi profili" on public.profili for select to authenticated
  using (id = auth.uid() or public.sono_attivo());
drop policy if exists "admin modifica profili" on public.profili;
create policy "admin modifica profili" on public.profili for update to authenticated
  using (public.sono_admin()) with check (public.sono_admin());

drop policy if exists "attivi assetti" on public.assetti;
create policy "attivi assetti" on public.assetti for all to authenticated
  using (public.sono_attivo()) with check (public.sono_attivo());

drop policy if exists "attivi prenotazioni" on public.prenotazioni;
create policy "attivi prenotazioni" on public.prenotazioni for all to authenticated
  using (public.sono_attivo()) with check (public.sono_attivo());

drop policy if exists "attivi agenda" on public.agenda;
create policy "attivi agenda" on public.agenda for all to authenticated
  using (public.sono_attivo()) with check (public.sono_attivo());

drop policy if exists "admin legge storico" on public.storico;
create policy "admin legge storico" on public.storico for select to authenticated
  using (public.sono_admin());

-- ---------- TEMPO REALE -------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['prenotazioni','assetti','agenda','profili'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------- PERMESSI (i progetti Supabase nuovi non li danno da soli) ----
grant usage on schema public to authenticated;
grant select, update on public.profili to authenticated;
grant select, insert, update, delete on public.assetti to authenticated;
grant select, insert, update, delete on public.prenotazioni to authenticated;
grant select, insert, update, delete on public.agenda to authenticated;
grant select on public.storico to authenticated;
revoke execute on function public.sono_attivo(), public.sono_admin(), public.crea_profilo(),
  public.firma_record(), public.firma_assetto(), public.registra_storico() from anon, public;
grant execute on function public.sono_attivo(), public.sono_admin() to authenticated;
