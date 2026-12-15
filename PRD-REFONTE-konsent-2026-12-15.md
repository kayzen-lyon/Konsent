# PRD — Refonte de konsent.kayzen-lyon.com (2026-12-15)

Référence : www.kayzen-lyon.com (kayzen-cf, branche `main`). Consignes : `CONSIGNE-VAGUE-1.md` et son complément vague 4 (accord permanent de Tarek : aucune question, décisions tranchées ici).

## 1. Constat (production relevée le 2026-12-15)

- Hébergement : Worker Cloudflare `konsent` (`Server: cloudflare`), Next.js 15.5 + OpenNext. **La config Wrangler n'est pas dans Git** (le dépôt n'a que `open-next.config.ts`) ; le Worker est déployé depuis l'autre PC (dernière version active du 2026-12-14, `7acbce06…`). Pas de tâche planifiée (`schedules` vide) : le cron `/api/cron/monitor` du `vercel.json` n'est plus relayé par Vercel, c'est un point à surveiller (hors périmètre, aucun cron créé).
- Liaisons de la version active : `ASSETS` (assets), `WORKER_SELF_REFERENCE` (service `konsent`), 22 secrets (base Neon, Supabase, signatures). Compat `2026-11-01`, drapeaux `nodejs_compat` et `global_fetch_strictly_public`. Domaine personnalisé rattaché côté Cloudflare.
- Base : `origin/main` (e3b608f, 2026-12-14), 23 commits en avance sur la copie locale (`D:/1x/Konsent`, non touchée, 0 modif).
- Lighthouse mobile de la production (avant) : performance 89, accessibilité 100, bonnes pratiques 100, SEO 100.
- Jetons de design déjà communs avec www (terracotta, marine, Outfit + Plus Jakarta Sans). L'enveloppe diffère : pas de bandeau haut, en-tête collant (pas « intelligent »), pas de sélecteur de langue, pas de méga-menu vers www, thème à trois états dont « Système » dans le pied de page, pied de page à quatre blocs avec partage, 4 colonnes et filigrane, hébergeur déclaré = Vercel (faux), TVA « art. 293 B du CGI », nom de l'agence « Kayzen Web », « agence web & IA à Lyon », « Conçu à Lyon ».
- Langues : français seul (aucun `hreflang`).
- Services publics à ne pas casser : `/api/badge`, `/api/rulepack`, `/api/openapi.json`, `/api/vendors`, `/api/juridictions`, `/llms.txt`, `/robots.txt`, `/sitemap.xml`, `/securite.txt`, `/telechargements/*`, `/veille/rss.xml`. Empreintes relevées avant (`/tmp/kbase`) et comparées après.

## 2. Cible

Enveloppe identique à www : bandeau, en-tête intelligent, méga-menu (Outils gratuits conservé, panneau KAYZEN vers www et les 6 applis), panneau mobile, sélecteur de langue (français seul), thème clair par défaut sans « système », progression de lecture et retour en haut, bouton d'accessibilité, héros avec « Réserver un échange de 30 min », pied de page en ligne. Contenu propre à Konsent (scanner, outils, référentiel, rapports) inchangé. Logos inchangés.

## 3. Lots

0. Repérage, audit, PRD, suivi. 1. Gabarit. 2. Mentions légales et identité. 3. Contenu français. 4. Langues (français seul). 5. Contrôles. 6. Préversion. 7. Publication si tout est vert.

## 4. Décisions prises (justification)

1. **Base `origin/main`** : branche par défaut, dernier commit du 2026-12-14, même jour que la dernière version déployée ; la production n'a pas de page ni de fonction absente de Git (routes comparées en ligne).
2. **Config Wrangler reconstituée à l'identique** (`wrangler.jsonc` : nom, compat, drapeaux, `ASSETS`, `WORKER_SELF_REFERENCE`) et ajoutée au dépôt ; les secrets ne sont ni lus ni recréés, `versions upload` les conserve. Aucune limite CPU déclarée (la version active n'en porte pas).
3. **Pas de nouvelle dépendance dans le code applicatif** ; l'adaptateur OpenNext est installé hors `package.json` si l'autre PC fait de même. À défaut, ajout en devDependency épinglée (voir suivi).
4. **Composants de www portés dans l'architecture Konsent** (Tailwind 4, jetons `flame`, `paper`, `line`, `navy-deep`) à partir du portage validé de Nexus ; `Header.tsx` et `Footer.tsx` gardent leur chemin.
5. **Appel principal conservé en premier** : le formulaire d'audit (gratuit, sans compte) ; le second appel du héros est « Réserver un échange de 30 min ». « Obtenir mon devis » reste dans le bandeau, le méga-menu et le panneau mobile (pas de troisième bouton dans le héros).
6. **Menu « Outils gratuits » conservé** comme panneau produit (ses vignettes sont les vraies captures) ; panneau « KAYZEN » ajouté.
7. **Sélecteur de langue : une seule entrée (Français).** Aucune langue inventée ; `hreflang` fr + x-default.
8. **Thème clair par défaut, jamais « Système »** : l'ancienne valeur `system` mémorisée est traitée comme clair ; le choix est dans l'en-tête, le sélecteur à trois états du pied de page disparaît.
9. **Réglages d'affichage (texte, contraste, animations)** déplacés dans un bouton d'accessibilité flottant comme sur www (mêmes clés de stockage, aucune régression).
10. **Pied de page en ligne** : 6 applis en vignettes, contact sur une ligne, liens légaux en barre du bas. Partage, statistiques, doublons et « Conçu à Lyon » retirés.
11. **Mentions légales** : bloc de `faits-legaux.md` ; TVA « art. L. 233-3 du CIBS » (prime sur www) ; hébergeur Cloudflare, IONOS pour le domaine, Neon pour la base ; Vercel retiré ; « Kayzen Web » remplacé par KAYZEN.
12. **« Lyon »** retiré des titres, descriptions, pied de page, `llms.txt`, JSON-LD ; conservé dans l'adresse légale et la juridiction.
13. **Nom du dirigeant** : conservé dans mentions légales, CGU, CGV, confidentialité ; retiré du JSON-LD, de `llms.txt` et des pages produit.
14. **Aucune allégation verte, aucun « hébergé en France »** : retirés s'ils existent.
15. **Les API publiques ne sont pas touchées** (aucun fichier de `app/api/`, `lib/` de moteur modifié hors constantes d'identité).
16. **Publication** : version déjà testée (`wrangler versions deploy <id>@100%`), après avance simple sur `main`, uniquement si les liaisons de la préversion sont identiques à la production. Cron : non reconstitué (aucune certitude), signalé.
