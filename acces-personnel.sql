-- Un identifiant par personne (prénom), même mot de passe pour tous.
-- L'identifiant choisit le profil : on ne peut ni voir « Je suis… » d'un autre, ni envoyer une demande pour lui.
alter table public.acces_equipe add column if not exists emp text, add column if not exists prenom text;
create or replace function public.ident(t text) returns text language sql immutable as $$
  select regexp_replace(translate(lower(trim(coalesce(t,''))), 'éèêëàâäîïôöûüùç', 'eeeeaaaiioouuuc'), '[^a-z0-9]', '', 'g') $$;
delete from public.acces_equipe;
insert into public.acces_equipe (nom, mdp, emp, prenom) values
  ('jp','cafe','e3','Jp'), ('benjamin','cafe','e4','Benjamin'), ('eliza','cafe','e6','Eliza'),
  ('colette','cafe','e1','Colette'), ('julie','cafe','e2','Julie'),
  ('jeanjacques','cafe','a1','Jean-Jacques'), ('olivier','cafe','a2','Olivier'), ('sabrina','cafe','a3','Sabrina');

create or replace function public.lire_planning(p_nom text, p_mdp text)
returns table (coll text, id text, data jsonb)
language plpgsql stable security definer set search_path = public as $$
declare a acces_equipe;
begin
  select * into a from acces_equipe x where x.nom = ident(p_nom) and x.mdp = p_mdp;
  if not found then raise exception 'acces refuse'; end if;
  return query select d.coll, d.id, d.data from docs d where d.coll in ('equipe', 'jours')
    union all select 'moi'::text, a.emp, jsonb_build_object('nom', a.prenom);
end $$;

create or replace function public.envoyer_demande(p_nom text, p_mdp text, p_data jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare nid text; a acces_equipe;
begin
  select * into a from acces_equipe x where x.nom = ident(p_nom) and x.mdp = p_mdp;
  if not found then raise exception 'acces refuse'; end if;
  if coalesce(p_data->>'type', '') not in ('conge', 'hs') then raise exception 'type invalide'; end if;
  if length(p_data::text) > 2000 then raise exception 'trop long'; end if;
  if (select count(*) from docs where coll = 'demandes' and data->>'statut' = 'attente') > 200 then raise exception 'trop de demandes'; end if;
  nid := to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);
  insert into docs (coll, id, data)
    values ('demandes', nid, (p_data - 'statut' - 'cree' - 'emp')
      || jsonb_build_object('emp', a.emp, 'nom', a.prenom, 'statut', 'attente', 'cree', now()));
  return nid;
end $$;
