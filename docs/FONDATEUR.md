# Compte fondateur de Family Barry

## Principe

- **Un seul fondateur**, enregistré dans la table `public.platform_founder` (une seule ligne possible).
  Le compte désigné est le compte personnel existant du créateur de la plateforme.
- Tous les pouvoirs passent par des **fonctions de la base** (`public.founder_*`). Chacune vérifie :
  1. que l'appelant est le fondateur,
  2. que sa session a été validée par **double authentification** (jeton `aal2`).

  Elle inscrit ensuite l'action dans `public.audit_log`, un journal en **ajout seul** : aucune modification ni
  suppression n'est possible, même par le fondateur.
- Les tables de modération, de paramètres et du journal n'acceptent **aucune écriture directe** depuis l'application.
- **Protections du compte fondateur** (imposées par la base) :
  - il ne peut être ni suspendu, ni bloqué, ni supprimé ;
  - son rôle et sa famille ne peuvent pas être modifiés par un autre compte ;
  - sa famille ne peut pas être suspendue.
- **Suspensions** : `private.my_family_id()` renvoie `null` pour un compte ou une famille suspendu. Toutes les
  règles d'accès (messages, finances, fichiers, appels…) coupent donc l'accès d'un coup, sans rien supprimer.
  Un compte suspendu ou bloqué ne peut plus se connecter et ses sessions sont fermées.
- **Suppression de compte** : uniquement pour un compte déjà suspendu ou bloqué, en retapant son adresse email.
  Les messages et opérations restent dans la famille, sans nom d'auteur.

## Espace fondateur : `/fondateur`

Pages : tableau de bord (statistiques et état des serveurs), utilisateurs, familles, signalements, journal (audit et
erreurs techniques), paramètres (inscriptions, création de familles, réunions, assistant, annonce) et sécurité
(double authentification, transfert).

À la première ouverture, l'espace demande de lier une application d'authentification (Google Authenticator,
Microsoft Authenticator, 2FAS…). Ensuite, **chaque connexion du compte fondateur** demande le code à 6 chiffres
(page `/verification`).

## Récupération du compte (indépendante de tout téléphone)

Le statut de fondateur est attaché au **compte** (table `platform_founder`), jamais à un appareil. Les pouvoirs
exigent seulement une session vérifiée (aal2) obtenue avec **n'importe lequel** des moyens ci-dessous.
Page : Espace fondateur › Sécurité (`/fondateur/securite`) ; pour les autres comptes : Profil › Sécurité (`/securite`).

1. **Plusieurs appareils équivalents** : téléphone, second téléphone/tablette, ordinateur (KeePassXC, Bitwarden,
   1Password) — tous liés comme applications TOTP. Aucun n'est « principal ».
2. **Codes de secours** : 10 codes à usage unique (`XXXXX-XXXXX`, 31¹⁰ combinaisons), stockés uniquement sous forme
   d'empreinte bcrypt (`public.recovery_codes`, illisible même par leur propriétaire). Affichés une seule fois :
   télécharger, imprimer, ranger hors du téléphone.
3. **Perte de tous les appareils** : connexion par mot de passe (ou « Mot de passe oublié ? ») puis page
   Vérification › « Utiliser un code de secours ». La base retire tous les anciens appareils, ferme les autres
   connexions, annule tout transfert en attente et ouvre un délai de sécurité de 72 h. 5 codes erronés bloquent la
   récupération 1 heure.
4. **Dernier recours (plus aucun code)** : uniquement depuis la console Supabase (SQL Editor) du propriétaire du
   projet : `select private.emergency_reset_mfa('adresse@email');`. Aucune page ni API ne peut l'appeler. Protégez
   donc le compte Supabase et le compte GitHub par leur propre double authentification.

### Protections contre une prise de contrôle

- **Délai de sécurité de 72 h** après l'ajout d'un appareil supplémentaire, une récupération, un verrouillage ou une
  réinitialisation d'urgence : les appareils plus anciens ne peuvent pas être retirés, les codes ne peuvent pas être
  remplacés, le statut de fondateur ne peut être ni transféré ni utilisé pour supprimer des comptes
  (`security_cooldown`). Le dernier appareil ne peut jamais être retiré (`last_factor`). Ces règles sont des
  déclencheurs sur `auth.mfa_factors`, pas de simples boutons masqués.
- **Alertes** : chaque événement est inscrit au journal (`security.*`) et envoyé en notification à tous les appareils
  du compte (route `/api/security/alert`, secret partagé coffre Supabase `security_alert_secret` ↔ variable Vercel
  `SECURITY_ALERT_SECRET`).
- **« Ce n'était pas moi »** : ferme toutes les autres connexions et gèle les actions sensibles 72 h.
- **Double authentification imposée par la base** : dès qu'un compte a un appareil validé, `my_family_id` ne
  renvoie rien sans session aal2 : aucune donnée familiale n'est lisible avec le seul mot de passe.

## Transfert du statut de fondateur

1. Le fondateur (session vérifiée) : Espace fondateur › Sécurité › « Proposer le transfert ». Il saisit l'adresse du
   successeur et tape TRANSFÉRER.
2. Le successeur voit une bannière dans l'application et dispose de **72 h** pour accepter. Il doit d'abord activer
   puis valider sa propre double authentification.
3. Le transfert est immédiat et inscrit au journal. L'ancien fondateur redevient un utilisateur ordinaire : sa
   famille et ses données ne changent pas.
