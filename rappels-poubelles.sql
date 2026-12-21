-- Rappels poubelles sur le téléphone des employés concernés
create table if not exists public.collectes (jour date, type text, primary key (jour, type));
alter table public.collectes enable row level security;
insert into public.collectes values ('2027-01-29','bleue'), ('2027-02-26','bleue'), ('2027-03-26','bleue'), ('2027-04-23','bleue'), ('2027-05-21','bleue'), ('2027-06-18','bleue'), ('2027-07-16','bleue'), ('2027-08-13','bleue'), ('2027-09-10','bleue'), ('2027-10-08','bleue'), ('2027-11-05','bleue'), ('2027-12-03','bleue'), ('2027-12-31','bleue'), ('2027-01-06','verre'), ('2027-01-13','verre'), ('2027-01-20','verre'), ('2027-01-27','verre'), ('2027-02-03','verre'), ('2027-02-10','verre'), ('2027-02-17','verre'), ('2027-02-24','verre'), ('2027-03-03','verre'), ('2027-03-10','verre'), ('2027-03-17','verre'), ('2027-03-24','verre'), ('2027-03-31','verre'), ('2027-04-01','verre'), ('2027-04-08','verre'), ('2027-04-15','verre'), ('2027-04-22','verre'), ('2027-04-29','verre'), ('2027-05-05','verre'), ('2027-05-12','verre'), ('2027-05-19','verre'), ('2027-05-26','verre'), ('2027-06-02','verre'), ('2027-06-09','verre'), ('2027-06-16','verre'), ('2027-06-23','verre'), ('2027-06-30','verre'), ('2027-07-07','verre'), ('2027-07-14','verre'), ('2027-07-21','verre'), ('2027-07-28','verre'), ('2027-08-04','verre'), ('2027-08-11','verre'), ('2027-08-18','verre'), ('2027-08-25','verre'), ('2027-09-01','verre'), ('2027-09-08','verre'), ('2027-09-15','verre'), ('2027-09-22','verre'), ('2027-09-29','verre'), ('2027-10-06','verre'), ('2027-10-13','verre'), ('2027-10-20','verre'), ('2027-10-27','verre'), ('2027-11-03','verre'), ('2027-11-10','verre'), ('2027-11-17','verre'), ('2027-11-24','verre'), ('2027-12-01','verre'), ('2027-12-08','verre'), ('2027-12-15','verre'), ('2027-12-22','verre'), ('2027-12-29','verre') on conflict do nothing;

-- Abonnement d'un téléphone de l'équipe (identifiant + mot de passe), rangé au nom de la personne
create or replace function public.abonner_rappels(p_nom text, p_mdp text, p_abo jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare a acces_equipe; k text;
begin
  select * into a from acces_equipe x where x.nom = ident(p_nom) and x.mdp = p_mdp;
  if not found then raise exception 'acces refuse'; end if;
  if coalesce(p_abo->>'endpoint', '') !~ '^https://' or length(p_abo::text) > 2000 then raise exception 'abonnement invalide'; end if;
  k := left(md5(p_abo->>'endpoint'), 32);
  insert into docs (coll, id, data) values ('push_equipe', k, jsonb_build_object('emp', a.emp, 'abo', p_abo, 'cree', now()))
    on conflict (coll, id) do update set data = excluded.data;
  return 'ok';
end $$;
revoke all on function public.abonner_rappels(text, text, jsonb) from public;
grant execute on function public.abonner_rappels(text, text, jsonb) to anon, authenticated;

-- moment = 'veille' (équipe d'après-midi, la veille) ou 'jour' (équipe du matin, le jour de collecte)
create or replace function public.envoyer_rappels(moment text) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare auj date := (now() at time zone 'Europe/Paris')::date; cible date; poste text; t text; lib text;
        emps jsonb; abos jsonb; vp text; vk text; n int := 0;
begin
  select valeur into vp from reglages where cle = 'vapid_public';
  select valeur into vk from reglages where cle = 'vapid_private';
  if moment = 'veille' then cible := auj + 1; poste := 'aprem'; else cible := auj; poste := 'matin'; end if;
  select d.data->poste into emps from docs d where d.coll = 'jours' and d.id = to_char(auj, 'YYYY-MM-DD');
  if emps is null or jsonb_array_length(emps) = 0 then return 0; end if;
  for t in select c.type from collectes c where c.jour = cible loop
    lib := case t when 'bleue' then 'la poubelle bleue (papiers)' else 'la poubelle rouge (verre)' end;
    select coalesce(jsonb_agg(p.data->'abo'), '[]'::jsonb) into abos from docs p
      where p.coll = 'push_equipe' and emps ? (p.data->>'emp');
    if jsonb_array_length(abos) > 0 then
      perform net.http_post(url := 'https://cohfjmrrxnshiayfbdzg.supabase.co/functions/v1/notifier',
        body := jsonb_build_object('vapid_public', vp, 'vapid_private', vk, 'abos', abos, 'url', './',
          'titre', 'Rappel poubelles',
          'texte', case when moment = 'veille' then 'Pense à sortir ' || lib || ' ce soir.' else 'Pense à sortir ' || lib || ' ce matin si ce n''est pas fait.' end),
        headers := '{"Content-Type":"application/json"}'::jsonb);
      n := n + jsonb_array_length(abos);
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.envoyer_rappels(text) from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname in ('poubelles-veille', 'poubelles-jour');
select cron.schedule('poubelles-veille', '0 16 * * *', $$select public.envoyer_rappels('veille')$$);
select cron.schedule('poubelles-jour', '0 6 * * *', $$select public.envoyer_rappels('jour')$$);
