// Programes socials del club i dades comunes per a correus i propostes.
// Dades confirmades per en David (cartells de setembre-octubre 2026, estat del club 25/11/2026 i dossier de l'1/12/2026).
// Neurodesenvolupament i Veterans tenen horari però encara no han arrencat: es comuniquen com a «grup obert, busquem participants».
// Si canvia un horari o un preu, es canvia aquí i es torna a publicar la web.

export const CLUB = {
  nom: "Club Tennis Taula Joves de Castelldefels",
  curt: "TTJ Castelldefels",
  tel: "613 040 168",
  mail: "ettcastelldefels@gmail.com",
  web: "ttjovescastelldefels.com",
  insta: "@ttjovescastelldefels"
};

export const PROGRAMES = {
  parkinson: {
    nom: "Programa Parkinson i Ictus", estat: "actiu",
    quan: "Divendres de 16:15 a 17:30", on: "Institut Les Marines (Castelldefels)", qui: "Lars van der Plasche", preu: "Matrícula 30 € + 20 € al mes",
    desc: "Tennis de taula per a persones amb Parkinson o que han patit un ictus. El grup funciona tota la temporada: 38 sessions, de setembre a juny.",
    correu: "Tenim un programa de tennis de taula per a persones amb Parkinson o que han patit un ictus: cada divendres de 16:15 a 17:30 a l'Institut Les Marines (Castelldefels), amb l'entrenador Lars van der Plasche. El grup funciona tota la temporada.",
    es: { nom: "Programa Parkinson i Ictus", correu: "Tenemos un programa de tenis de mesa para personas con Parkinson o que han sufrido un ictus: cada viernes de 16:15 a 17:30 en el Institut Les Marines (Castelldefels), con el entrenador Lars van der Plasche. El grupo funciona toda la temporada." }
  },
  neuro: {
    nom: "Grup de neurodesenvolupament", estat: "obert",
    quan: "Dijous de 17:30 a 18:45", on: "Institut Les Marines (Castelldefels)", preu: "Matrícula 20 € + 20 € al mes · la primera classe és de prova",
    desc: "Grup de tennis de taula adaptat per a persones amb necessitats del neurodesenvolupament. És un grup obert: ara busquem participants.",
    correu: "Hem obert un grup de tennis de taula adaptat per a persones amb necessitats del neurodesenvolupament: dijous de 17:30 a 18:45 a l'Institut Les Marines (Castelldefels). La primera classe és de prova i ara busquem participants.",
    es: { nom: "Grupo de neurodesarrollo", correu: "Hemos abierto un grupo de tenis de mesa adaptado para personas con necesidades del neurodesarrollo: jueves de 17:30 a 18:45 en el Institut Les Marines (Castelldefels). La primera clase es de prueba y ahora buscamos participantes." }
  },
  veterans: {
    nom: "Grup Veterans (gent gran)", estat: "obert",
    quan: "Dimarts o dijous de 16:15 a 17:30", on: "Gimnàs de l'Institut Josep Lluís Sert (Castelldefels)",
    desc: "Grup de tennis de taula per a gent gran. No cal experiència: s'hi juga des del primer dia. És un grup obert: ara busquem participants.",
    correu: "Tenim un grup de tennis de taula per a gent gran, el Grup Veterans: dimarts o dijous de 16:15 a 17:30 al gimnàs de l'Institut Josep Lluís Sert (Castelldefels). No cal experiència i ara busquem participants.",
    es: { nom: "Grupo Veteranos (personas mayores)", correu: "Tenemos un grupo de tenis de mesa para personas mayores, el Grup Veterans: martes o jueves de 16:15 a 17:30 en el gimnasio del Institut Josep Lluís Sert (Castelldefels). No hace falta experiencia y ahora buscamos participantes." }
  },
  dones: {
    nom: "Grup de Dones", estat: "actiu",
    quan: "Divendres de 18:30 a 20:00", on: "Institut Les Marines (Castelldefels)",
    desc: "Sense experiència prèvia, a qualsevol edat i nivell. A més, cada any organitzem tres torneigs femenins amb l'entitat NYX, amb unes 60 jugadores cadascun.",
    correu: "Tenim un Grup de Dones: divendres de 18:30 a 20:00 a l'Institut Les Marines (Castelldefels), sense experiència prèvia, a qualsevol edat i nivell. També organitzem cada any tres torneigs femenins amb l'entitat NYX.",
    es: { nom: "Grup de Dones", correu: "Tenemos un Grup de Dones: viernes de 18:30 a 20:00 en el Institut Les Marines (Castelldefels), sin experiencia previa, a cualquier edad y nivel. También organizamos cada año tres torneos femeninos con la entidad NYX." }
  }
};
export const GENERAL = {
  correu: "Tenim grups de tennis de taula per a tothom: un programa per a persones amb Parkinson o que han patit un ictus, un Grup de Dones i grups oberts per a gent gran i per a persones amb necessitats del neurodesenvolupament, a l'Institut Les Marines i a l'Institut Josep Lluís Sert (Castelldefels).",
  es: "Tenemos grupos de tenis de mesa para todo el mundo: un programa para personas con Parkinson o que han sufrido un ictus, un Grup de Dones y grupos abiertos para personas mayores y para personas con necesidades del neurodesarrollo, en el Institut Les Marines y el Institut Josep Lluís Sert (Castelldefels)."
};

// Col·lectiu de l'entitat (camp «c» de la llista) → programes que li proposem, per ordre
export function programesDe(c) {
  c = String(c || "");
  if (/gent gran/i.test(c)) return ["veterans"];
  if (/alzheimer|demènc/i.test(c)) return ["veterans", "parkinson"];
  if (/parkinson|ictus|dany cerebral/i.test(c)) return ["parkinson"];
  if (/neurodesenvolupament|down|tea|tdah/i.test(c)) return ["neuro"];
  if (/dones/i.test(c)) return ["dones"];
  return ["parkinson", "dones", "veterans", "neuro"];
}
export const programaGeneral = progs => progs.length > 2;

// Càrrecs (frase del correu en minúscula; signatura amb majúscula). Els de la proposta d'empresa són a dossier-textos.js.
export const CARREC_FRASE = {
  ca: { David: "president i director tècnic", Queralt: "secretària de la junta", Lars: "vocal de la junta", Albert: "vocal de la junta" },
  es: { David: "presidente y director técnico", Queralt: "secretaria de la junta", Lars: "vocal de la junta", Albert: "vocal de la junta" }
};
export const CARREC_SIGNA = {
  ca: { David: "President i Director Tècnic", Queralt: "Secretària de la Junta", Lars: "Vocal de la Junta", Albert: "Vocal de la Junta" },
  es: { David: "Presidente y Director Técnico", Queralt: "Secretaria de la Junta", Lars: "Vocal de la Junta", Albert: "Vocal de la Junta" }
};
