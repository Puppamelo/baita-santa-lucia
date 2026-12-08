-- =====================================================================
--  CESTINO: recupero delle prenotazioni e note cancellate
--  Da eseguire DOPO 01_database.sql (SQL Editor -> New query -> Run)
-- =====================================================================

-- firma: durante un ripristino mantiene chi l'aveva inserita, segna chi ripristina
create or replace function public.firma_record() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and current_setting('baita.ripristino', true) = '1' then
    new.modificato_da := auth.uid();
    new.modificato_il := now();
  elsif tg_op = 'INSERT' then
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

-- storico: un inserimento fatto da ripristino si registra come "ripristinata"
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
    values (auth.uid(), n,
      case when current_setting('baita.ripristino', true) = '1' then 'ripristinata' else 'inserita' end,
      tg_table_name, rid, null, to_jsonb(new));
  else
    insert into storico (utente, utente_nome, azione, tabella, record_id, prima, dopo)
    values (auth.uid(), n, 'modificata', tg_table_name, rid, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end $$;

-- cestino: prenotazioni e note cancellate negli ultimi 90 giorni e non ancora ripristinate
create or replace function public.cestino()
returns table (id bigint, quando timestamptz, utente uuid, utente_nome text, tabella text, prima jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.quando, s.utente, s.utente_nome, s.tabella, s.prima
  from storico s
  where public.sono_attivo()
    and s.azione = 'cancellata'
    and s.tabella in ('prenotazioni', 'agenda')
    and s.quando > now() - interval '90 days'
    and not (s.tabella = 'prenotazioni' and exists (select 1 from prenotazioni p where p.id::text = s.record_id))
    and not (s.tabella = 'agenda' and exists (select 1 from agenda a where a.id::text = s.record_id))
  order by s.quando desc
  limit 300;
$$;

-- ripristina: rimette la prenotazione/nota cancellata com'era (stesso id)
create or replace function public.ripristina(sid bigint) returns void
language plpgsql security definer set search_path = public as $$
declare s storico%rowtype;
begin
  if not public.sono_attivo() then raise exception 'Non autorizzato'; end if;
  select * into s from storico where storico.id = sid and azione = 'cancellata';
  if not found then raise exception 'Elemento non trovato nel cestino'; end if;
  perform set_config('baita.ripristino', '1', true);
  if s.tabella = 'prenotazioni' then
    insert into prenotazioni select * from jsonb_populate_record(null::prenotazioni, s.prima);
  elsif s.tabella = 'agenda' then
    insert into agenda select * from jsonb_populate_record(null::agenda, s.prima);
  else
    raise exception 'Non ripristinabile';
  end if;
  perform set_config('baita.ripristino', '0', true);
exception when unique_violation then
  raise exception 'Già ripristinata';
end $$;

revoke execute on function public.cestino(), public.ripristina(bigint) from anon, public;
grant execute on function public.cestino(), public.ripristina(bigint) to authenticated;
revoke execute on function public.firma_record(), public.registra_storico() from anon, public;
