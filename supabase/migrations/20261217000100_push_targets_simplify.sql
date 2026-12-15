-- Retire la première version des fonctions push protégées par une clé serveur (remplacées par
-- push_targets(uuid[]) et push_forget(uuid), limitées à la famille de l'utilisateur).
drop function if exists public.push_targets(text, uuid[]);
drop function if exists public.push_forget(text, uuid);
drop function if exists private.check_server_key(text, text);
drop table if exists private.server_keys;
