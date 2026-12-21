-- Demandes de l'équipe (congés, heures sup) : envoyées avec le code commun, lisibles par le responsable seul.
create or replace function public.envoyer_demande(p_nom text, p_mdp text, p_data jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare nid text;
begin
  if not exists (select 1 from acces_equipe a
                 where lower(a.nom) = lower(trim(p_nom)) and a.mdp = p_mdp) then
    raise exception 'acces refuse';
  end if;
  if coalesce(p_data->>'type', '') not in ('conge', 'hs') then raise exception 'type invalide'; end if;
  if not exists (select 1 from docs where coll = 'equipe' and id = p_data->>'emp') then raise exception 'employe inconnu'; end if;
  if length(p_data::text) > 2000 then raise exception 'trop long'; end if;
  if (select count(*) from docs where coll = 'demandes' and data->>'statut' = 'attente') > 200 then raise exception 'trop de demandes'; end if;
  nid := to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);
  insert into docs (coll, id, data)
    values ('demandes', nid, (p_data - 'statut' - 'cree') || jsonb_build_object('statut', 'attente', 'cree', now()));
  return nid;
end $$;
revoke all on function public.envoyer_demande(text, text, jsonb) from public;
grant execute on function public.envoyer_demande(text, text, jsonb) to anon, authenticated;
