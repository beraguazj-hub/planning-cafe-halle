# Planning Café de la Halle — webapp autonome

Site statique (HTML/JS) + base Supabase gratuite. Aucun lien avec Claude.

## Fichiers
- `index.html` : la page (vues Mois, Semaine, Jour, Tableau, « Je suis… », Heures pour le responsable).
- `store.js` : lecture/écriture dans Supabase, mises à jour en direct.
- `config.js` : adresse du projet Supabase et clé publique « anon ».
- `supabase.js` : bibliothèque Supabase (v2.120.1), embarquée pour ne dépendre d'aucun CDN.
- `schema.sql` : à exécuter une fois dans Supabase > SQL Editor.

## Mise en place
1. Supabase : créer un projet (région Europe), exécuter `schema.sql`, puis les données reprises de l'ancienne page.
2. Authentication > Users : créer l'utilisateur du responsable (e-mail + mot de passe), et désactiver les inscriptions publiques (Authentication > Sign In / Providers > « Allow new users to sign up »).
3. SQL : `insert into editeurs(email) values ('adresse-du-responsable');`
4. Remplir `config.js` (Project Settings > API).
5. Héberger le dossier (GitHub Pages, Netlify ou Cloudflare Pages).

## Sécurité
- Tout le monde peut lire le planning (équipe, jours) avec le lien.
- Seuls les e-mails de la table `editeurs`, connectés via « Espace responsable » en bas de page, peuvent modifier et voir la paie. La règle est appliquée par la base elle-même.
