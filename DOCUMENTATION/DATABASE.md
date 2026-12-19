# Base de données Supabase

> Relevé effectué en direct sur le projet le 17/12/2026 (lecture seule) et comparé au dépôt.

## Projet

| Élément | Valeur |
|---|---|
| Projet | `aarydttyaqyctwxrrsoj` (organisation « Family Barry » `eirnctlyzxnfosbzjduk`) |
| URL | `https://aarydttyaqyctwxrrsoj.supabase.co` |
| Région | eu-west-1 (Irlande) |
| Postgres | 17.12 |
| Offre | **Gratuite** (Nano : 0,5 Go de RAM, 500 Mo de base, 60 connexions directes, mise en pause après 7 jours d'inactivité, **aucune sauvegarde automatique**) |
| Extensions | plpgsql, pgcrypto, uuid-ossp, pg_stat_statements, supabase_vault, pg_net. **pg_cron n'est pas installé.** |
| Fonctions Edge | aucune |
| Coffre (Vault) | un secret : `security_alert_secret` (doit être égal à la variable Vercel `SECURITY_ALERT_SECRET`) |

## Migrations : dépôt et base

Le dossier `supabase/migrations/` contient **15 fichiers** ; la base a enregistré **18 migrations**. Les deux
historiques ont des numéros différents (les fichiers ont été renommés et regroupés), mais **le contenu est
équivalent** ; cela a été vérifié objet par objet :

- 27 tables dans la base = 27 tables créées par les fichiers ;
- 8 déclencheurs applicatifs = 8 dans les fichiers ;
- 83 fonctions dans `public` et `private` = 82 dans les fichiers + `public.rls_auto_enable`, créée automatiquement
  par la plateforme Supabase (option « activer RLS automatiquement »), pas par le projet ;
- toutes les politiques RLS (44 `public`, 9 `storage`, 4 `realtime`) sont présentes dans les fichiers (certaines
  sont créées par une boucle `format()` dans `20261215000000_family_barry_init.sql`).

Correspondance des 3 migrations de la base sans fichier homonyme :

| Migration en base | Contenu repris dans |
|---|---|
| `group_calls_quota_stop` | `20261215020000_group_calls_realtimekit.sql` (`gc_quota_stop`) |
| `avatar_path_check_family_change` | `20261220000000_finance_details_avatars.sql` |
| `access_state_mfa_enabled` | `20261223000100_account_recovery_fix.sql` |

**Pour reconstruire une base vide** : appliquer les 15 fichiers dans l'ordre alphabétique (voir RESTAURATION.md).
**Ne jamais ré-appliquer ces fichiers sur la base de production** : elle les a déjà.

## Tables (schéma `public`, toutes avec RLS activé)

| Table | Colonnes | Liens |
|---|---|---|
| `account_moderation` | user_id uuid, status text, reason text, until timestamptz, updated_by uuid, updated_at timestamptz | auth.users |
| `assistant_events` | id uuid, family_id uuid, user_id uuid, kind text, transcript text, action text, entry_id uuid, input_tokens int, output_tokens int, cache_read_tokens int, created_at timestamptz | families, profiles |
| `audit_log` | id bigint, at timestamptz, actor_id uuid, actor_email text, action text, target_type text, target_id text, details jsonb | (ajout seul, déclencheurs anti-modification) |
| `calls` | id uuid, family_id uuid, caller_id uuid, callee_id uuid, kind text, status text, created_at, answered_at, ended_at timestamptz, decline_token uuid | families, profiles |
| `contributions` | id uuid, family_id uuid, title text, amount_per_member bigint, due_date date, notes text, archived bool, created_by uuid, created_at | families, profiles |
| `events` | id uuid, family_id uuid, title text, starts_at timestamptz, location text, description text, created_by uuid, created_at | families, profiles |
| `families` | id uuid, name text, invite_code text (unique), created_by uuid, created_at, currency text | auth.users |
| `family_moderation` | family_id uuid, status text, reason text, updated_by uuid, updated_at | auth.users, families |
| `finance_entries` | id uuid, family_id uuid, kind text, amount bigint, category text, label text, occurred_on date, occurred_time time, member_id uuid, contribution_id uuid, beneficiary_id uuid, beneficiary_name text, created_by uuid, created_at | contributions, families, profiles |
| `founder_transfers` | id uuid, from_user uuid, to_user uuid, status text, created_at, expires_at, decided_at | auth.users |
| `group_call_attendance` | id uuid, call_id uuid, family_id uuid, user_id uuid, kind text, rtk_participant_id text, joined_at, last_seen_at, left_at, left_reason text | families, group_calls, profiles |
| `group_call_invites` | call_id uuid, user_id uuid, family_id uuid, created_at, invited_by uuid | families, group_calls, profiles |
| `group_calls` | id uuid, family_id uuid, created_by uuid, kind text, max_participants int (2 à 100), rtk_meeting_id text, status text, ended_reason text, created_at, ended_at | families, profiles |
| `incidents` | id bigint, at timestamptz, source text, message text, path text, digest text, user_id uuid, details jsonb | — |
| `messages` | id uuid, family_id uuid, author_id uuid, body text, created_at, audio_path text, audio_duration_ms int, audio_peaks smallint[], image_path text, image_width int, image_height int | families, profiles |
| `native_push_tokens` | id uuid, user_id uuid, token text, platform text, created_at, updated_at | auth.users |
| `platform_founder` | singleton bool (une seule ligne), user_id uuid, since timestamptz | auth.users |
| `platform_settings` | key text, value jsonb, updated_by uuid, updated_at | auth.users |
| `profiles` | id uuid, display_name text, family_id uuid, role text (admin / member), created_at, avatar_path text | auth.users, families |
| `push_subscriptions` | id uuid, user_id uuid, endpoint text, p256dh text, auth text, created_at | auth.users |
| `recovery_codes` | id bigint, user_id uuid, code_hash text (bcrypt), created_at, used_at, revoked_at | auth.users |
| `reports` | id uuid, reporter_id uuid, family_id uuid, target_user uuid, category text, message text, status text, founder_note text, created_at, resolved_at, resolved_by uuid | auth.users, families, profiles |
| `rtk_alerts` | month date, pool text, level text, sent_at | — (héritage RealtimeKit) |
| `rtk_cloudflare_usage` | month date, total_minutes numeric, fetched_at | — (héritage RealtimeKit) |
| `security_state` | user_id uuid, failed_attempts int, locked_until, cooldown_started_at, cooldown_until timestamptz, cooldown_reason text, updated_at | auth.users |
| `shopping_items` | id uuid, family_id uuid, name text, quantity text, bought bool, created_by uuid, created_at | families, profiles |
| `tasks` | id uuid, family_id uuid, title text, assigned_to uuid, due_date date, done bool, created_by uuid, created_at | families, profiles |

Les colonnes `rtk_*` et les tables `rtk_*` datent de la première version des réunions (Cloudflare RealtimeKit),
remplacée par le maillage WebRTC. Elles sont conservées et ne gênent pas.

## Règles d'accès (RLS)

- Modèle général : une ligne est visible et modifiable si `family_id = (select private.my_family_id())`.
  Pour `tasks`, `shopping_items`, `events` : 4 politiques (`_select`, `_insert`, `_update`, `_delete`) générées
  par une boucle. Finances et cotisations : lecture pour tous les membres, écriture pour les administrateurs
  (`private.is_family_admin()`).
- `profiles` : lecture des membres de sa famille ; un utilisateur ne peut modifier que **son propre** `display_name` (droit limité à cette colonne) ; rôle et famille changent uniquement par fonctions.
- `push_subscriptions`, `native_push_tokens` : uniquement les lignes de l'utilisateur.
- Tables du fondateur (`platform_*`, `*_moderation`, `audit_log`, `reports`, `founder_transfers`, `incidents`) :
  lecture très restreinte, **aucune écriture directe** ; tout passe par les fonctions `founder_*`.
- `recovery_codes`, `security_state` : aucune lecture directe des empreintes ; accès par fonctions `security_*`.
- Storage (`storage.objects`) : `voice_*`, `photo_*`, `avatar_*` (select / insert / delete) ; le premier segment
  du chemin est l'identifiant de la famille (ou de l'utilisateur pour les avatars).
- Realtime (`realtime.messages`) : `call_signaling_*` (participants de l'appel) et `meet_signaling_*` (membres
  de la famille, réunion active).
- Le rôle `anon` n'a aucun droit sur les tables de données.

## Fonctions importantes

**Schéma `private`** (24, non exposées à l'API) : `my_family_id`, `is_family_admin`, `is_founder`, `founder_id`,
`require_founder`, `is_strong_session` (aal2), `has_verified_factor`, `account_blocked`, `family_blocked`,
`new_invite_code`, `handle_new_user`, `calls_set_times`, `audit`, `audit_immutable`, `protect_founder_profile`,
`protect_founder_moderation`, `factor_guard`, `security_alert` (pg_net), `start_cooldown`, `cooldown_active`,
`emergency_reset_mfa` (console SQL uniquement), `setting`, `gc_max_duration`, `gc_stale_interval`.

**Schéma `public`** (59, appelées par l'application via `rpc`) :
- Famille : `create_family`, `join_family`, `leave_family`, `regenerate_invite_code`, `finance_summary`, `signups_open`.
- Appels : `my_ringing_call`, `expire_stale_calls`, `decline_call_with_token`, `push_targets`, `push_forget`,
  `save_push_subscription`, `native_targets`, `native_forget`, `save_native_token`.
- Réunions : `gc_create`, `gc_invite`, `gc_reserve_attendance`, `gc_attach_participant`, `gc_heartbeat`,
  `gc_close_attendance`, `gc_end_call`, `gc_sweep`, `gc_set_meeting`, `gc_quota_stop`, `rtk_*` (héritage).
- Assistant : `assistant_usage`.
- Sécurité : `my_access_state`, `security_status`, `security_generate_recovery_codes`, `security_recover_with_code`,
  `security_lockdown`, `security_alert_targets`, `report_incident`, `submit_report`.
- Fondateur : `founder_overview`, `founder_users`, `founder_user`, `founder_families`, `founder_family`,
  `founder_reports`, `founder_update_report`, `founder_incidents`, `founder_audit`, `founder_log_view`,
  `founder_set_account_status`, `founder_set_family_status`, `founder_set_member_role`, `founder_remove_member`,
  `founder_regenerate_invite`, `founder_delete_account`, `founder_set_setting`, `founder_transfer_start`,
  `founder_transfer_accept`, `founder_transfer_cancel`.

## Déclencheurs

| Table | Déclencheur | Rôle |
|---|---|---|
| `auth.users` | `on_auth_user_created` | crée le profil |
| `public.calls` | `calls_set_times` | horodatage réponse / fin |
| `public.audit_log` | `audit_log_no_update`, `audit_log_no_truncate` | journal en ajout seul |
| `public.profiles` | `profiles_protect_founder` | rôle et famille du fondateur intouchables |
| `public.account_moderation` | `account_moderation_protect_founder` | fondateur non suspendable |
| `auth.mfa_factors` | `zz_family_barry_factor_guard_add` / `_del` | délai de sécurité 72 h, dernier appareil protégé, alertes |

## Stockage (Storage)

| Espace | Public | Taille max | Types |
|---|---|---|---|
| `voice-messages` | non | 10 Mo | audio/webm, ogg, mp4, mpeg, aac, x-m4a, wav |
| `message-photos` | non | 8 Mo | image/jpeg, png, webp |
| `message-files` | non | 20 Mo | application/octet-stream (tout fichier, toujours téléchargé, jamais affiché) |
| `avatars` | non | 2 Mo | image/jpeg, png, webp |

Lecture par **liens signés** temporaires uniquement.

## Temps réel

Publication `supabase_realtime` : `messages`, `calls`, `group_calls`, `group_call_invites`.

## Configuration hors SQL (tableau de bord Supabase, à reproduire à la main en cas de nouveau projet)

- Authentication → URL Configuration : Site URL `https://family-barry-kohl.vercel.app`, Redirect URLs
  `https://family-barry-kohl.vercel.app/**`.
- Authentication → Providers → Email (confirmation d'email : vérifier l'état actuel dans le tableau de bord ;
  voir `docs/DEPLOIEMENT_VERCEL.md` §5).
- Authentication → Multi-Factor : TOTP activé (utilisé par le fondateur et les comptes qui l'activent).
- Vault : secret `security_alert_secret`.
- Les e-mails, modèles et limites d'envoi ne sont pas versionnés : les noter si vous les modifiez.

## Sauvegarde et restauration des données

Voir **RESTAURATION.md** et les scripts de `scripts/sauvegarde/`. Résumé :

- Offre gratuite : **aucune sauvegarde automatique téléchargeable**. Il faut faire soi-même un `pg_dump`
  régulier (script `sauvegarde-base.sh`) et copier les fichiers Storage (`sauvegarde-fichiers.mjs`).
- Les sauvegardes de données contiennent des données privées des membres : **jamais dans GitHub** (le dépôt
  est **public**), jamais dans l'archive du code. Les chiffrer et les ranger hors ligne.
