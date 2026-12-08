# Commandes Discord

Permission **Gérer le serveur** requise par défaut (ajustable par commande
depuis Paramètres du serveur → Intégrations → [nom du bot]).

## `/set-channel`

Ajoute/retire un salon d'annonces. Plusieurs salons possibles : chaque
annonce est postée dans tous les salons enregistrés.

```
/set-channel salon:#annonces
/set-channel salon:#annonces retirer:true
```

| Option | Requis | Description |
| --- | --- | --- |
| `salon` | oui | Salon à ajouter ou retirer |
| `retirer` | non | `true` pour retirer au lieu d'ajouter |

## `/salon-admin`

Définit le salon de contrôle (un seul), où le bot demande confirmation avant
d'annoncer un tournoi trouvé déjà existant.

```
/salon-admin salon:#staff-tournois
```

| Option | Requis | Description |
| --- | --- | --- |
| `salon` | oui | Salon de contrôle |
| `retirer` | non | `true` pour désactiver |

Sans salon de contrôle configuré : avertissement en log, aucune confirmation
postée. La création automatique n'est pas affectée.

## `/set-role`

Rôle mentionné en tête des annonces publiques.

```
/set-role role:@Weekly
```

| Option | Requis | Description |
| --- | --- | --- |
| `role` | oui | Rôle à mentionner |
| `retirer` | non | `true` pour retirer la mention |

Mention enveloppée dans un spoiler (`||@Weekly||`) : notification envoyée,
tag masqué dans le message.

## `/next-tournament`

Déclenche la vérification quotidienne à la demande.

```
/next-tournament
```

Aucune option. Quatre cas :

- aucune ligne `Weekly` à venir → message d'erreur
- tournoi déjà existant → confirmation postée dans le salon de contrôle,
  accusé de réception dans le salon d'exécution
- recherche en échec (impossible de savoir s'il existe) → rien n'est proposé,
  le salon de contrôle est prévenu
- aucun doublon → boutons **Oui, créer** / **Non** ; sur oui, l'existence est
  revérifiée (le clic peut être tardif), puis création + publication + annonce
  avec suivi en direct du statut

Contrairement à la vérification automatique, ignore la limite J-3 : prend le prochain tournoi,
quelle que soit son échéance.

## `/set-results-channel`

Définit le salon (un seul) où sont publiés les résultats et les graphs de top 8.

```
/set-results-channel salon:#resultats
```

| Option | Requis | Description |
| --- | --- | --- |
| `salon` | oui | Salon des résultats |
| `retirer` | non | `true` pour désactiver |

## `/top8`

Publie les résultats à la demande, par exemple après avoir terminé un bracket
resté ouvert.

```
/top8
/top8 lien:https://www.start.gg/tournament/72-hit-combo-27
```

| Option | Requis | Description |
| --- | --- | --- |
| `lien` | non | Tournoi visé ; par défaut la dernière weekly du sheet, jour même compris |
| `republier` | non | `true` pour reposter des résultats déjà publiés |
