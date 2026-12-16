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

## Récupération du compte

1. **Mot de passe oublié** : écran de connexion › « Mot de passe oublié ? ». Un lien est envoyé à l'adresse du
   compte ; il faut l'ouvrir sur le même téléphone. Protégez cette boîte email par sa propre double authentification.
2. **Téléphone perdu** : utilisez le second appareil lié (Espace fondateur › Sécurité › Ajouter un appareil). Il est
   fortement recommandé d'en lier deux.
3. **Dernier recours** : le propriétaire du projet Supabase se connecte à supabase.com, ouvre
   Authentication › Users › le compte du fondateur, puis supprime le facteur MFA perdu. Il pourra en lier un nouveau
   à la connexion suivante. Il n'existe aucun autre accès caché.

## Transfert du statut de fondateur

1. Le fondateur (session vérifiée) : Espace fondateur › Sécurité › « Proposer le transfert ». Il saisit l'adresse du
   successeur et tape TRANSFÉRER.
2. Le successeur voit une bannière dans l'application et dispose de **72 h** pour accepter. Il doit d'abord activer
   puis valider sa propre double authentification.
3. Le transfert est immédiat et inscrit au journal. L'ancien fondateur redevient un utilisateur ordinaire : sa
   famille et ses données ne changent pas.
