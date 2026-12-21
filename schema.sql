-- Planning Café de la Halle : base de données (à coller une fois dans Supabase > SQL Editor)

create table if not exists public.docs (
  coll text not null,            -- 'equipe', 'jours' ou 'paie'
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (coll, id)
);

-- Les personnes autorisées à modifier (par e-mail de connexion)
create table if not exists public.editeurs (email text primary key);

create or replace function public.est_editeur() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.editeurs
                 where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
grant execute on function public.est_editeur() to anon, authenticated;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before update on public.docs
  for each row execute function public.touch_updated_at();

alter table public.docs enable row level security;
alter table public.editeurs enable row level security;

-- Tout le monde lit le planning ; la paie n'est lisible que par les éditeurs.
drop policy if exists lire on public.docs;
create policy lire on public.docs for select
  using (coll <> 'paie' or public.est_editeur());
drop policy if exists ajouter on public.docs;
create policy ajouter on public.docs for insert with check (public.est_editeur());
drop policy if exists modifier on public.docs;
create policy modifier on public.docs for update
  using (public.est_editeur()) with check (public.est_editeur());
drop policy if exists supprimer on public.docs;
create policy supprimer on public.docs for delete using (public.est_editeur());
-- (aucune règle sur editeurs : la liste n'est lisible et modifiable que depuis Supabase)

-- Mises à jour en direct sur les téléphones
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- Droits de base (les nouveaux projets Supabase ne les donnent plus d'office)
grant usage on schema public to anon, authenticated;
grant select on public.docs to anon, authenticated;
grant insert, update, delete on public.docs to authenticated;

-- Ajouter le responsable :
-- insert into public.editeurs(email) values ('adresse@exemple.fr');
