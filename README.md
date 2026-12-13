# TTJ Castelldefels — Mapa tècnic del club

Punt d'entrada únic. Aquí hi ha **què és cada peça, on viu i què cal vigilar**.
Si alguna cosa canvia (URL, claus, hosting), s'actualitza aquest fitxer.
Tot el que no consta aquí o està marcat **[PENDENT]** s'ha de confirmar abans de donar-ho per bo.

## Les peces

| Peça | Què fa | On és el codi | URL | Desplegament |
|---|---|---|---|---|
| **Web del club** | Web pública, inscripció, programes, SEO | `web-ttjovescastelldefels/` (aquest repo) | https://ttjovescastelldefels.com | Netlify (lloc `effulgent-douhua-2febf0`), automàtic a cada push a `main` |
| **TT Circuit** | Rànquing ELO, jornades, inscripcions al Circuit Obert | `circuit-app/` (aquest repo) | https://circuittt.netlify.app | Netlify (lloc propi) · `npm install && npm run build` |
| **App de socis / famílies** | Perfil, assistència, avisos, quotes, botiga, estadístiques, còpies | repo **privat** `Catachun/ttj-club-app` | https://beautiful-pithivier-cd1198.netlify.app (adreça que usa el codi de l'app) | Netlify (lloc propi) · `npm install && npm run build` |
| **App de captació (Captació TTJ)** | Equip de Sponsors: empreses, entitats i escoles, seguiment, dossier i propostes, cartera de sponsors, mapa | repo `Catachun/captacio-ttj` | https://captacio-ttj.netlify.app | Netlify (lloc `captacio-ttj`, compte del club), automàtic a cada push a `main` del seu repo · Firebase `ttj-captacio` |
| **Automatització d'Instagram** | Publica la cua de posts a @ttjovescastelldefels | `instagram/` + `.github/workflows/` (aquest repo) | — | GitHub Actions |
| **Preinscripcions → Drive** | Rep el formulari web, desa fila al full i carpeta a Drive | `inscripcions-apps-script/` (aquest repo) | — | Google Apps Script (manual, vegeu `LLEGEIX-ME.md`) |

## Repos

- `Catachun/Liga-TT-Joves-Castelldefels` — web, circuit, Instagram, inscripcions. **Públic** → mai hi van claus ni dades de famílies.
- `Catachun/ttj-club-app` — app de socis. **Privat.**
- `Catachun/captacio-ttj` — app de captació (equip de Sponsors).

## Com es publica

- **Web i circuit:** push a `main` → Netlify actualitza en 1-2 min. No es puja res a mà.
- **App de captació:** push a `main` del repo `Catachun/captacio-ttj` → Netlify (enllaçat l'11/12/2026; abans es publicava a mà amb un zip). Les regles de Firestore **no** es publiquen soles: es pugen des de Cloud Shell amb el compte del club. L'avís diari és un Apps Script que s'instal·la a part. Les dades (contactes, seguiment, cartera de sponsors) viuen només a Firebase: mai al repo.
- **Instagram:** afegir un `.json` a `instagram/queue/` amb `"ready": true` i fer push → l'acció `Publicar a Instagram` el publica i el marca com a publicat. Marc de patrocinadors: `instagram/compose.py` i `instagram/template/`. Usuaris dels patrocinadors: `instagram/sponsors.json`.
- **App de socis:** push al seu repo → Netlify. Les funcions de `netlify/functions/` inclouen tasques programades (còpies, estadístiques, recordatoris, vigilant); no es toquen sense revisar l'horari.

## Secrets i claus (només noms, mai valors)

| Nom | On viu | Per a què |
|---|---|---|
| `IG_USER_ID`, `IG_ACCESS_TOKEN`, `GH_SECRETS_PAT` | Secrets de GitHub Actions (aquest repo) | Publicar a Instagram i renovar el token |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `FIREBASE_SERVICE_ACCOUNT` | Variables d'entorn de Netlify (app de socis) | Correus i accés d'administració a Firebase |
| `ADMIN_PIN_MASTER`, `ADMIN_PINS_VENUES` (JSON `{"joves":"…"}`), `FIREBASE_SERVICE_ACCOUNT` | Variables d'entorn de Netlify (TT Circuit) | Codis d'administrador (mai al codi) i escriptura privilegiada a Firebase des del servidor |

Les claus web de Firebase (`AIza…`) que surten al codi són públiques per disseny: la seguretat la donen **les regles de Firestore/Storage**.

## Què caduca / cal renovar

- **Token d'Instagram:** caduca als 60 dies, però l'acció `Renovar token d'Instagram` l'amplia sola el dia 1 de cada mes (i desa el nou valor a `IG_ACCESS_TOKEN`). Renovat l'1/12/2026 → vàlid fins cap a l'1/3/2027. Només cal intervenir si GitHub envia un correu d'error: llavors es regenera a Meta for Developers → app → *API setup with Instagram login* i s'actualitza `IG_ACCESS_TOKEN`.
- **Domini `ttjovescastelldefels.com`:** titular David Garcia. Venç l'1 de setembre. Contacte actualitzat a David (ja no Dani Murga).
- **Comptes de botigues (Google Play 25 $ únic / Apple 99 $ any):** només si es publica el Circuit; vegeu `circuit-app/GUIA_PUBLICACIO_STORES.md`.

## Accessos

Només David Garcia (president) té accés a GitHub, Netlify, Meta, Firebase i el domini. Decisió seva (2/12/2026): ningú més hi toca.

## Normes de treball

- Tot el publicat respecta la Matriu (Bloc D): no exposar menors ni col·lectius adaptats com a reclam, no exagerar.
- Idioma per defecte de web i Instagram: català.
- Dades de famílies i menors: només al repo privat i a Firebase; mai al repo públic.
- Un xat de treball = una tasca. En acabar, si ha canviat alguna cosa d'aquest mapa, s'actualitza aquest fitxer.

## Firebase

- **TT Circuit** → projecte `tt-joves-castelldefels-league`. Seguretat (des del 13/12/2026):
  - Els codis d'admin NO són al codi: es validen a `netlify/functions/check-pin.js`, que dona un testimoni signat de 12 h.
  - Les accions d'admin (crear/esborrar jornades i jugadors, tancar jornada i ELO, fusionar perfils, etc.) passen per `netlify/functions/admin-write.js` (firebase-admin).
  - Regles de Firestore (`circuit-app/firestore.rules`, publicades des de la consola): el navegador només pot llegir, crear un jugador nou (ELO 500, 0 partits), editar el seu perfil i escriure inscripcions, resultats i quadres. No pot esborrar res ni tocar ELO, fases ni podis. Per tornar enrere: Firestore → Regles → versió anterior → Restaurar.
  - Només hi ha la seu `joves` (Sert); Espronceda ja no existeix.
  - Proves: `cd circuit-app && npm test` simula jornades completes (suís, grups, nivellats, quadres, ELO, taules) i comprova duplicats, estadístiques i pantalla de TV. Cal passar-les abans de publicar.
  - Pantalla de TV/projector: `https://circuittt.netlify.app/?tv=1` (només lectura, sense login; `&j=<id>` força una jornada).
- **App de captació** → projecte propi `ttj-captacio` (compte ettcastelldefels@gmail.com).
- **App de socis** → projecte propi `ttj-club-app`, i a més llegeix (només lectura) els jugadors del projecte del Circuit. Són bases de dades separades: tocar-ne una no afecta l'altra.

## Pendent d'aclarir

- [PENDENT] Revisar les regles de Firestore/Storage abans d'activar dades reals a l'app de socis.
