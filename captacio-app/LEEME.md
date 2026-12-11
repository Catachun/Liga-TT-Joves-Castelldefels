# Captació TTJ · puesta en marcha

App web (PWA) para que el equipo de captación (David, Lars, Queralt, Albert, Gonzalo) lleve empresas, entidades y escuelas desde el móvil. Netlify + Firebase (plan gratuito).

## 1. Firebase (10 min)
1. https://console.firebase.google.com → **Añadir proyecto** → nombre `ttj-captacio` (Analytics no hace falta).
2. **Authentication** → Empezar → Método de acceso → **Google** → Habilitar → Guardar.
3. **Firestore Database** → Crear base de datos → modo producción → ubicación `eur3 (europe-west)`.
4. Firestore → pestaña **Reglas** → pega el contenido de `firestore.rules` → **Publicar**.
5. Configuración del proyecto (rueda) → General → **Tus apps** → icono `</>` (web) → nombre `Captació TTJ` → Registrar.
   Copia el bloque `firebaseConfig` y pégalo en `web/config.js` (sustituye los `PEGA_AQUI`).

## 2. Netlify (2 min)
1. https://app.netlify.com → **Add new site → Deploy manually** → arrastra la carpeta **`web`** (con `config.js` ya editado). `firestore.rules` y esta guía no se publican.
2. Site configuration → Change site name → por ejemplo `captacio-ttj` → la app queda en `https://captacio-ttj.netlify.app`.
3. Vuelve a Firebase → Authentication → Configuración → **Dominios autorizados** → Añadir dominio → `captacio-ttj.netlify.app`.

## 3. Cargar los datos (1 min, solo la primera vez)
1. Abre la app con tu cuenta (dgarcialopez.81@gmail.com o la del club).
2. **Més → Importar dades** → marca «Importar també el seguiment» → elige `captacio_dades_inicials.json`.
3. Listo: 1.419 empresas, 223 entidades y 113 escuelas, con lo que ya estaba apuntado.

## 4. Pasar el enlace al grupo
Cada uno entra con su Google y la instala en el móvil (Android: menú ⋮ → «Añadir a pantalla de inicio»; iPhone: Compartir → «Añadir a pantalla de inicio»).

## Cambios habituales
- **Añadir o quitar a alguien:** desde la app, Més → «Qui pot entrar» (solo admins). Las reglas leen la lista del documento `config/equip`.
- **Actualizar las listas base:** generar un JSON nuevo e importarlo desde Més (sin marcar «seguiment»): el seguimiento no se pierde.
- **Modo demo:** si `config.js` no está configurado (o con `?demo` en la URL) la app funciona solo en ese navegador, para probar.

## Estructura de datos (Firestore)
- `base/meta`, `base/c0…cN`: listas base troceadas (se cachean en el móvil; pocas lecturas).
- `seguiment/{id}`: estado, responsable, próximo paso y datos corregidos de cada contacto tocado.
- `activitat/{auto}`: historial (quién, cuándo, qué).
- `extra/{auto}`: contactos nuevos añadidos por el equipo.
- `config/equip`: nombres del equipo y quién es admin (se crea al importar).

Ni los datos ni los correos del equipo están en la web publicada: solo se cargan con un usuario autorizado.


## Login de Google en iPhone (cambio del 9/12/2026)
El login se sirve desde el propio dominio de la app para que funcione en iPhone y en navegadores que bloquean cookies de terceros:
- `web/config.js`: `authDomain: "captacio-ttj.netlify.app"`.
- `web/_redirects`: Netlify reenvía `/__/auth/*` y `/__/firebase/*` a `ttj-captacio.firebaseapp.com`.
- Google Cloud → Google Auth Platform → Clientes → «Web client (auto created by Google Service)»: añadidos el origen `https://captacio-ttj.netlify.app` y la URI de redirección `https://captacio-ttj.netlify.app/__/auth/handler`.
Si algún día cambia el dominio de la app, hay que cambiar esos tres sitios.

## Dossier personalizado por empresa (desde el 9/12/2026, versión 2.2)
- En la ficha de cada empresa: botón **«Preparar el dossier»**. Genera en el móvil un PDF de 15 páginas a partir del dossier general v3: portada con «Propuesta para [empresa]» y su logo, página nueva con la propuesta (por qué encaja, paquete, patrocinios a parte, contacto), logo en ropa, vallas y lona, y contraportada con quien lo envía. Se envía por WhatsApp o correo desde el propio móvil y queda apuntado en el historial (próximo paso: llamar en 1 semana).
- **Plantilla:** el PDF del dossier v3 se sube una vez desde la app (Més → «Dossier de patrocini (admin)»). Se guarda en Firestore, en `base/dossier` (info) y `base/dossier_0…n` (trozos de 700 KB). Las reglas actuales ya lo permiten (base: lee el equipo, escriben los admins).
- **Textos:** `web/dossier-textos.js` (paquetes, patrocinios sueltos, activaciones y el texto de cada sector). Las posiciones del logo están en `web/dossier-pdf.js` y están medidas sobre el dossier v3: si cambia el diseño, hay que revisarlas.
- **Librerías:** pdf-lib y fontkit, y las fuentes Bebas Neue y DM Sans, se cargan de cdn.jsdelivr.net (o unpkg.com) solo al generar el primer dossier; luego quedan guardadas en el móvil.
- Los logos se guardan solo en el móvil de quien los sube.

## Versión 3 (11/12/2026)
- **Correos y WhatsApp con plantilla** (`web/plantilles.js`, `web/programes.js`): botones Correu/WhatsApp de la ficha. Primer contacte, Recordatori, Enviar el dossier/la proposta, Després de la reunió; català o castellano; se apunta solo.
- **Propuesta PDF para entidades y escuelas** (`web/proposta-pdf.js`, `web/img/escut.png`): 2 páginas en catalán. Entidades: los grupos que encajan según el colectivo (horario, lugar, precio). Escuelas: «Escoles a taula!».
- **Cartera de sponsors** (pestaña Sponsors; colección `cartera`): importe, renovación, contacto, contraprestaciones con check, renovar +1 año. Se carga con `cartera_sponsors.json` desde Més → Importar dades.
- **Reuniones**: día, hora y lugar al apuntar «Hem quedat per parlar»; archivo .ics y enlace a Google Calendar.
- **Mapa y ruta** (`web/mapa.js`; colección `geo`): Leaflet + OpenStreetMap; coordenadas con Nominatim (1 por segundo, se guardan para todo el equipo); ruta de hasta 10 paradas abierta en Google Maps.
- **Objetivos y dinero en juego** (pestaña Equip; `config/objectius`): objetivos semanales por persona y euros propuestos/negociando/cerrados.
- **Logo automático** (`web/logos.js`): Wikidata/Wikimedia Commons y el icono de la web, siempre como opciones.
- **Aviso diario** (`avis-diari/`): Apps Script de la cuenta del club, lunes a viernes a las 8, correo a cada persona con lo que le toca.
- Reglas: `firestore.rules` añade `cartera` y `geo` (solo el equipo; borrar, solo admins).
