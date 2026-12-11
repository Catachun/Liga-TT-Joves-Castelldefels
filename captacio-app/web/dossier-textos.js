// Textos del dossier personalitzat (en castellà, com el dossier v3).
// Tot surt del dossier de patrocini 2026-27 validat (respostes de l'1/12/2026).
// Si en David vol canviar un text, es canvia aquí i es torna a publicar la web.

// Paquets acumulatius (pàgina 10 del dossier)
export const NIVELLS = [
  { n: 1, nom: "Empresa Colaboradora", preu: 600,
    base: "Incluye:",
    items: ["Tu logo y enlace en la web y en las apps del club", "2 publicaciones en Instagram con tu marca",
      "Tu logo en la rejilla de patrocinadores de cada publicación de resultados", "Tu oferta difundida a las familias del club",
      "Informe de retorno a final de temporada"] },
  { n: 2, nom: "Colaborador de Proyecto", preu: 1500,
    base: "Todo lo de Empresa Colaboradora, y además:",
    items: ["4 publicaciones en Instagram con tu marca", "1 valla de juego con tu logo", "Tu logo en la botella del club",
      "Vinculación a un proyecto del club, deportivo o social, a tu elección"] },
  { n: 3, nom: "Partner Oro", preu: 3000,
    base: "Todo lo de Colaborador de Proyecto, y además:",
    items: ["8 publicaciones en Instagram con tu marca", "2 vallas de juego con tu logo",
      "Tu logo también en la mochila, el chándal y la parka", "1 activación con tu empresa: torneo de plantilla, clínic, jornada del Circuit…"] },
  { n: 4, nom: "Patrocinador Principal", preu: 5000, max: 2,
    base: "Todo lo de Partner Oro, y además:",
    items: ["12 publicaciones en Instagram con tu marca", "4 vallas de juego con tu logo", "Tu logo en el pecho de la camiseta de juego",
      "La lona exterior de la calle Via Fèrrea", "El naming del primer equipo (Segona Nacional)", "2 activaciones con tu empresa",
      "Stand en el Open Ciutat de Castelldefels (sujeto a permiso municipal)", "Exclusividad en tu sector"] }
];

// Patrocinis independents (pàgina 11)
export const EXTRES = [
  { k: "open", nom: "Open Ciutat de Castelldefels", preu: 2000, det: "tu nombre en el título del torneo, stand y vallas" },
  { k: "femeni", nom: "Equipo femenino · Primera Nacional", preu: 2000, det: "tu logo en el pecho de sus camisetas" },
  { k: "cantera", nom: "Cantera · grupos de base", preu: 1500, det: "tu logo en la ropa de los niños y jóvenes de la escuela" },
  { k: "circuit", nom: "TT Circuit · 10 jornadas", preu: 1200, det: "tu nombre en el circuito y tu logo en su app" },
  { k: "nyx", nom: "Torneos femeninos NYX", preu: 900, det: "tu marca en los tres torneos del año" },
  { k: "parkinson", nom: "Programa Parkinson i Ictus", preu: 800, det: "tu logo en todo el programa, 38 sesiones" },
  { k: "dones", nom: "Grup de Dones", preu: 800, det: "tu logo en todo lo del grupo, todo el año" }
];

// Activacions (pàgina 9)
export const ACTIVACIONS = {
  plantilla: { nom: "Torneo para tu plantilla", det: "Solo para tu empresa, en el Institut Josep Lluís Sert, hasta 40 jugadores. Lo organizamos todo nosotros." },
  clinic: { nom: "Clínic en tu empresa", det: "Un entrenador del club va a tus oficinas a enseñar tenis de mesa a tu equipo." },
  mesa: { nom: "Una mesa para tu oficina", det: "Te ayudamos a instalarla a través de Madison Sports, nuestra tienda oficial." },
  oferta: { nom: "Oferta para las familias del club", det: "Un descuento exclusivo, difundido por el Canal de WhatsApp, Instagram y la web, con un código para medirlo." },
  stand: { nom: "Stand en el Open Ciutat", det: "En el Pavelló Can Roca, con 400–500 personas en un fin de semana. Sujeto a permiso municipal." },
  jornada: { nom: "Una jornada del TT Circuit con tu nombre", det: "Presencia en la sala, entrega de premios y difusión en la app y en redes." },
  campus: { nom: "Presencia en el campus de verano", det: "Tu marca en la ropa y en la comunicación a las familias en verano." }
};

// Perfils per sector: el text «Por qué encaja», 3 activacions i els patrocinis a part que es proposen per defecte.
// «re» es compara amb el sector de la llista (camp c, en català).
export const SECTORS = [
  { k: "auto", nom: "Concesionarios y automoción", re: /concession|automoci|taller|estaci[oó] de servei/i,
    text: "98 jugadores federados y sus familias, casi 8 de cada 10 de Castelldefels, Viladecans y Gavà, que se mueven cada semana entre entrenos, partidos y torneos. Un público local que compra y cuida su coche cerca de casa. Y en el Open Ciutat, con 400–500 personas en un fin de semana, tu stand puede estar a la vista de todos.",
    acts: ["stand", "oferta", "plantilla"], extres: ["open"] },
  { k: "super", nom: "Supermercados y grandes superficies", re: /supermercat|aliment|centre comercial|gran superf|bricolatge|llar|electr[oò]nica/i,
    text: "Las familias del club hacen la compra en Castelldefels, Viladecans y Gavà. Con una oferta exclusiva para ellas, difundida por el Canal de WhatsApp, Instagram y la web, y un código propio, sabrás cuántos clientes te llegan del club. Y tu marca puede dar nombre a una de las 10 jornadas del TT Circuit, con la entrega de premios incluida.",
    acts: ["oferta", "jornada", "stand"], extres: ["circuit"] },
  { k: "hotel", nom: "Hoteles", re: /hotel|allotjament/i,
    text: "El Open Ciutat de Castelldefels reúne a 238 jugadores y 400–500 personas en un fin de semana de julio, con jugadores y familias de toda Catalunya. Además, somos sede de torneos de la Federación Catalana durante la temporada. Gente que viene de fuera y necesita dónde dormir y comer cerca de la sala.",
    acts: ["stand", "oferta", "plantilla"], extres: ["open"] },
  { k: "rest", nom: "Restauración", re: /restaura|bars|cafeter|c[aà]tering/i,
    text: "Cada temporada movemos mucha gente: 62 partidos de liga en casa, 10 jornadas del TT Circuit, tres torneos NYX con unas 60 jugadoras cada uno y el Open Ciutat, con 400–500 personas en un fin de semana. Gente que come y cena cerca de la sala. Tu oferta para las familias del club las puede llevar directamente a tu local.",
    acts: ["oferta", "jornada", "plantilla"], extres: [] },
  { k: "salut", nom: "Salud y bienestar", re: /cl[ií]nic|salut|dental|fisio|farm[aà]c|resid[eè]nci|[oò]ptic/i,
    text: "Somos un club de deporte para todas las edades, de los niños de la escuela a los adultos que entrenan cada semana. Y desde hace 4 años, un grupo estable de Parkinson i Ictus, con una sesión cada viernes. Una marca de salud encaja de forma natural en un proyecto así, delante de familias de Castelldefels, Viladecans y Gavà.",
    acts: ["oferta", "plantilla", "jornada"], extres: ["parkinson"] },
  { k: "esport", nom: "Deporte", re: /esport|gimn/i,
    text: "Hablamos el mismo idioma: 98 deportistas federados, de niños a adultos, que entrenan de lunes a viernes y compiten los fines de semana en ocho equipos. Tu marca llega a gente que ya hace deporte y a sus familias. La cantera, con los grupos de Iniciación, Tecnificación y los jóvenes de Competición, es su espacio natural.",
    acts: ["oferta", "campus", "jornada"], extres: ["cantera"] },
  { k: "empresa", nom: "Industria, logística y distribución", re: /distribuci|majorist|log[ií]stica|transport|ind[uú]stri|construcci/i,
    text: "El tenis de mesa es fácil de jugar para todo el mundo, sin experiencia previa, y por eso funciona tan bien dentro de una empresa: un torneo para tu plantilla o un clínic en tus oficinas. Y tu marca se asocia a un proyecto social real, con datos que puedes incluir en tu memoria de RSC.",
    acts: ["plantilla", "clinic", "mesa"], extres: [] },
  { k: "serveis", nom: "Banca, seguros y servicios", re: /banca|assegur|assessor|advoca|immobili/i,
    text: "Un banco, una aseguradora o una asesoría viven de la confianza de su zona. Con tu marca en el club llegas cada semana a 98 jugadores y a sus familias, sobre todo de Castelldefels, Viladecans y Gavà. Y apoyas programas sociales estables, como Parkinson i Ictus o el Grup de Dones, que puedes incluir en tu memoria de RSC.",
    acts: ["oferta", "plantilla", "clinic"], extres: [] },
  { k: "comerc", nom: "Comercio local", re: /roba|cal[cç]at|complements|perruquer|est[eè]tica|veterin|mascot/i,
    text: "Tu negocio y el club comparten territorio. Con una oferta exclusiva para las familias, difundida por el Canal de WhatsApp, Instagram y la web, llegas a 98 jugadores federados y a sus familias, sobre todo de Castelldefels, Viladecans y Gavà. Con un código propio, tú mismo mides las ventas que te llegan del club.",
    acts: ["oferta", "jornada", "campus"], extres: [] },
  { k: "formacio", nom: "Formación y academias", re: /formaci|acad[eè]m|escol/i,
    text: "Trabajamos cada día con niños, jóvenes y sus familias: la escuela del club va de la Iniciación a la Competición, de lunes a viernes, en el Sert y en Les Marines. Una academia encaja aquí de forma natural: puedes apoyar a la cantera y llegar a las familias con una oferta exclusiva.",
    acts: ["oferta", "campus", "jornada"], extres: ["cantera"] },
  { k: "rsc", nom: "Gran empresa y fundaciones (RSC)", re: /fase 1|fundaci|rsc|social/i,
    text: "Un impacto que se puede contar: grupos estables toda la temporada, como Parkinson i Ictus (38 sesiones al año) o el Grup de Dones, y tres torneos al año con NYX, una entidad que acompaña a mujeres en riesgo de exclusión y al colectivo LGTBI. Todo con datos reales para tu memoria de RSC, en Castelldefels y el Baix Llobregat.",
    acts: ["plantilla", "clinic", "oferta"], extres: [] },
  { k: "general", nom: "Otros sectores", re: null,
    text: "Un club que crece cada temporada: de 24 a 98 jugadores federados desde 2021, ocho equipos y hasta 500 personas en el Open Ciutat. Tu marca llega cada semana a jugadores y familias, sobre todo de Castelldefels, Viladecans y Gavà, y se asocia a un proyecto con impacto social real, que se puede visitar y medir.",
    acts: ["oferta", "plantilla", "stand"], extres: [] }
];

export function sectorDe(categoria) {
  const c = String(categoria || "");
  return SECTORS.find(s => s.re && s.re.test(c)) || SECTORS[SECTORS.length - 1];
}
// Mida de l'empresa → nivell que es proposa per defecte (es pot canviar abans de generar)
export function nivellDe(mida) { return mida === "Molt gran" ? 3 : mida === "Gran" ? 2 : 1; }

// Càrrec de qui envia (surt a la proposta i a la contraportada). Es pot canviar a l'app.
export const CARRECS = {
  David: "Presidente y Director Técnico", Queralt: "Secretaria de la Junta", Lars: "Vocal de la Junta", Albert: "Vocal de la Junta"
};
export const CARREC_DEFECTE = "Equipo de patrocinio";
export const NOMS_COMPLETS = { David: "David Garcia", Lars: "Lars van der Plasche", Queralt: "Queralt Farràs", Albert: "Albert Carmona" };
