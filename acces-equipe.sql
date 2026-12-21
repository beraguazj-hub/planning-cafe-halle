-- Accès équipe : la lecture du planning demande un identifiant et un mot de passe communs.
create table if not exists public.acces_equipe (nom text primary key, mdp text not null);
alter table public.acces_equipe enable row level security;
insert into public.acces_equipe values ('cafe', 'cafe') on conflict (nom) do update set mdp = excluded.mdp;

drop policy if exists lire on public.docs;
create policy lire on public.docs for select using (public.est_editeur());
revoke select on public.docs from anon;

create or replace function public.lire_planning(p_nom text, p_mdp text)
returns table (coll text, id text, data jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from acces_equipe a
                 where lower(a.nom) = lower(trim(p_nom)) and a.mdp = p_mdp) then
    raise exception 'acces refuse';
  end if;
  return query select d.coll, d.id, d.data from docs d where d.coll in ('equipe', 'jours');
end $$;
revoke all on function public.lire_planning(text, text) from public;
grant execute on function public.lire_planning(text, text) to anon, authenticated;
