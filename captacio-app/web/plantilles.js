// Plantilles de correu i WhatsApp. Empreses: castellà per defecte (com el dossier). Entitats i escoles: català per defecte.
// Tot es pot retocar a l'app abans d'enviar-ho. Les dades surten de programes.js i dossier-textos.js.
import { PROGRAMES, GENERAL, CLUB, CARREC_FRASE, CARREC_SIGNA } from "./programes.js";

export const PLANTILLES = {
  E: [["primer", "Primer contacte"], ["seguiment", "Recordatori"], ["dossier", "Enviar el dossier"], ["gracies", "Després de la reunió"]],
  N: [["primer", "Primer contacte"], ["seguiment", "Recordatori"], ["proposta", "Enviar la proposta"], ["gracies", "Després de la reunió"]],
  S: [["primer", "Primer contacte"], ["seguiment", "Recordatori"], ["proposta", "Enviar la proposta"], ["gracies", "Després de la reunió"]]
};
export const IDIOMA_DEFECTE = { E: "es", N: "ca", S: "ca" };

const ACTS = {
  es: { plantilla: "un torneo para tu plantilla", clinic: "un clínic en tu empresa", mesa: "una mesa para tu oficina", oferta: "una oferta para las familias del club", stand: "un stand en el Open Ciutat", jornada: "una jornada del TT Circuit con tu nombre", campus: "presencia en el campus de verano" },
  ca: { plantilla: "un torneig per a la vostra plantilla", clinic: "un clínic a la vostra empresa", mesa: "una taula per a la vostra oficina", oferta: "una oferta per a les famílies del club", stand: "un estand a l'Open Ciutat", jornada: "una jornada del TT Circuit amb el vostre nom", campus: "presència al campus d'estiu" }
};
const llista = (xs, lang) => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + (lang === "es" ? " y " : " i ") + xs[xs.length - 1];

export function textPlantilla({ t, k, lang, ctx }) {
  const es = lang === "es";
  const nom = (ctx.nom || "").trim(), ent = ctx.entitat || (es ? "tu empresa" : "la vostra entitat");
  const frase = CARREC_FRASE[lang][ctx.usuari] || (es ? "del equipo de patrocinio" : "de l'equip de patrocini");
  const rolF = ", " + frase + " del ";
  const signa = ctx.rolSigna || CARREC_SIGNA[lang][ctx.usuari] || (es ? "Equipo de patrocinio" : "Equip de patrocini");
  const firma = `${ctx.remitent}\n${signa} · ${CLUB.curt}\n${ctx.tel || CLUB.tel}\n${CLUB.web}`;
  const firmaWa = `${ctx.remitent} · ${CLUB.curt}`;
  const hola = es ? `Hola${nom ? " " + nom : ""}:` : `Bon dia${nom ? ", " + nom : ""}:`;
  const holaWa = es ? `Hola${nom ? " " + nom : ""}, soy ${ctx.remitent} del ${CLUB.nom}.` : `Hola${nom ? " " + nom : ""}, sóc ${ctx.remitent} del ${CLUB.nom}.`;
  const adeu = es ? "Un saludo," : "Moltes gràcies,";
  const soc = (es ? "Soy " : "Sóc ") + ctx.remitent + rolF + CLUB.nom;
  const progs = ctx.progs || [];
  const prog = progs.length > 2 || !progs.length ? (es ? GENERAL.es : GENERAL.correu) : progs.map(p => es ? PROGRAMES[p].es.correu : PROGRAMES[p].correu).join(" ");
  const progNom = progs.length === 1 ? (es ? PROGRAMES[progs[0]].es.nom : PROGRAMES[progs[0]].nom) : (es ? "tenis de mesa para todo el mundo" : "tennis de taula per a tothom");
  const acts = (ctx.sector?.acts || ["oferta", "plantilla", "stand"]).map(a => ACTS[lang][a]);
  const cosa = t === "S" ? "«Escoles a taula!»" : t === "N" ? (es ? `el ${progNom}` : `el ${progNom}`) : "";
  let r;

  if (t === "E") {
    if (k === "primer") r = {
      assumpte: es ? `${ent} y el TTJ Castelldefels: una propuesta de colaboración` : `${ent} i el TTJ Castelldefels: una proposta de col·laboració`,
      cos: es ? `${hola}\n\n${soc}. Somos un club sin ánimo de lucro con 98 jugadores federados y ocho equipos, el primero en Segona Nacional y el femenino en Primera Nacional, sobre todo de Castelldefels, Viladecans y Gavà.\n\nNo te proponemos solo poner un logo, sino acciones concretas para ${ent}: ${llista(acts, lang)}. Y te damos datos para medir el retorno.\n\n¿Te va bien que lo hablemos en una reunión de 20 minutos, cuando te venga mejor? También te puedo enviar el dossier con una propuesta pensada para ${ent}.\n\n${adeu}\n${firma}`
        : `${hola}\n\n${soc}. Som un club sense ànim de lucre amb 98 jugadors federats i vuit equips, el primer a Segona Nacional i el femení a Primera Nacional, sobretot de Castelldefels, Viladecans i Gavà.\n\nNo us proposem només posar-hi un logo, sinó accions concretes per a ${ent}: ${llista(acts, lang)}. I us donem dades per mesurar-ne el retorn.\n\nUs va bé que en parlem en una reunió de 20 minuts, quan us vagi millor? També us puc enviar el dossier amb una proposta pensada per a ${ent}.\n\n${adeu}\n${firma}`,
      wa: es ? `${holaWa} Tenemos una propuesta de colaboración para ${ent}, con acciones concretas como ${llista(acts.slice(0, 2), lang)}. ¿Te envío el dossier o lo hablamos 20 minutos? Gracias.`
        : `${holaWa} Tenim una proposta de col·laboració per a ${ent}, amb accions concretes com ${llista(acts.slice(0, 2), lang)}. Us envio el dossier o en parlem 20 minuts? Gràcies.`
    };
    if (k === "seguiment") r = {
      assumpte: es ? `Propuesta de colaboración para ${ent}` : `Proposta de col·laboració per a ${ent}`,
      cos: es ? `${hola}\n\nTe escribí hace unos días para presentarte el ${CLUB.curt} y una propuesta de colaboración para ${ent}. ¿Has podido verla?\n\nSi te va bien, te llamo esta semana o quedamos 20 minutos donde te venga mejor.\n\n${adeu}\n${firma}`
        : `${hola}\n\nUs vaig escriure fa uns dies per presentar-vos el ${CLUB.curt} i una proposta de col·laboració per a ${ent}. L'heu pogut mirar?\n\nSi us va bé, us truco aquesta setmana o quedem 20 minuts on us vagi millor.\n\n${adeu}\n${firma}`,
      wa: es ? `Hola${nom ? " " + nom : ""}, soy ${ctx.remitent} del ${CLUB.curt}. ¿Pudiste ver la propuesta para ${ent}? Si te va bien, te llamo esta semana.`
        : `Hola${nom ? " " + nom : ""}, sóc ${ctx.remitent} del ${CLUB.curt}. Heu pogut mirar la proposta per a ${ent}? Si us va bé, us truco aquesta setmana.`
    };
    if (k === "dossier") r = {
      assumpte: es ? `Propuesta de patrocinio para ${ent} · ${CLUB.curt}` : `Proposta de patrocini per a ${ent} · ${CLUB.curt}`,
      cos: es ? `${hola}\n\nComo te comenté, te envío el dossier con la propuesta para ${ent}. En la segunda página tienes lo que te proponemos y por qué creemos que encaja.\n\nTe llamo en unos días para comentarlo. Si prefieres que quedemos, dime cuándo te va bien.\n\n${adeu}\n${firma}`
        : `${hola}\n\nTal com us vaig comentar, us envio el dossier amb la proposta per a ${ent}. A la segona pàgina hi teniu el que us proposem i per què creiem que encaixa.\n\nUs truco d'aquí a uns dies per comentar-ho. Si preferiu que quedem, digueu-me quan us va bé.\n\n${adeu}\n${firma}`
    };
    if (k === "gracies") r = {
      assumpte: es ? `Gracias por recibirnos · ${CLUB.curt}` : `Gràcies per rebre'ns · ${CLUB.curt}`,
      cos: es ? `${hola}\n\nGracias por tu tiempo. Como quedamos, te preparo la propuesta para ${ent} y te la envío en los próximos días.\n\nCualquier cosa, aquí me tienes.\n\n${adeu}\n${firma}`
        : `${hola}\n\nGràcies pel vostre temps. Tal com vam quedar, us preparo la proposta per a ${ent} i us l'envio els propers dies.\n\nQualsevol cosa, aquí em teniu.\n\n${adeu}\n${firma}`
    };
  } else {
    const presentacio = t === "S"
      ? (es ? "Os escribo para presentaros «Escoles a taula!»: un taller de tenis de mesa de una hora por grupo-clase dentro del horario de Educación Física, con monitores y material del club, y una jornada final en el club con las familias. Está pensado para primaria, encaja con el currículo de Educación Física (Decreto 175/2022) y el centro no tiene que hacer ninguna gestión administrativa."
        : "Us escric per presentar-vos «Escoles a taula!»: un taller de tennis de taula d'una hora per grup-classe dins l'horari d'Educació Física, amb monitors i material del club, i una jornada final al club amb les famílies. Està pensat per a primària, encaixa amb el currículum d'Educació Física (Decret 175/2022) i el centre no ha de fer cap gestió administrativa.")
      : prog;
    const demana = t === "S"
      ? (es ? "Os lo podemos presentar cuando os vaya bien, sin ningún compromiso. Si queréis, os envío la propuesta en PDF." : "Us el podem presentar quan us vagi bé, sense cap compromís. Si voleu, us envio la proposta en PDF.")
      : (es ? "Os escribo por si os encaja hacerlo llegar a las personas que atendéis, o venir a ver una sesión. Si queréis, os envío la propuesta en PDF y os la presentamos cuando os vaya bien."
        : "Us escric per si us encaixa fer-ho arribar a les persones que ateneu, o venir a veure una sessió. Si voleu, us envio la proposta en PDF i us la presentem quan us vagi bé.");
    const entitatTxt = es ? "una entidad deportiva sin ánimo de lucro. Nuestro lema es «Esport i inclusió»" : "una entitat esportiva sense ànim de lucre. El nostre lema és «Esport i inclusió»";
    if (k === "primer") r = {
      assumpte: t === "S" ? (es ? `Escoles a taula! Tenis de mesa en ${ent}` : `Escoles a taula! Tennis de taula a ${ent}`)
        : (es ? `${progNom.charAt(0).toUpperCase() + progNom.slice(1)} en Castelldefels · ${CLUB.curt}` : `${progNom.charAt(0).toUpperCase() + progNom.slice(1)} a Castelldefels · ${CLUB.curt}`),
      cos: `${hola}\n\n${soc}, ${entitatTxt}.\n\n${presentacio}\n\n${demana}\n\n${adeu}\n${firma}`,
      wa: t === "S"
        ? (es ? `${holaWa} Os quería presentar «Escoles a taula!», un taller de tenis de mesa dentro del horario de Educación Física, con monitores y material del club. ¿Os envío la propuesta? ¡Gracias!` : `${holaWa} Us volia presentar «Escoles a taula!», un taller de tennis de taula dins l'horari d'Educació Física, amb monitors i material del club. Us envio la proposta? Gràcies!`)
        : `${holaWa} ${prog} ${es ? "¿Os encajaría hacerlo llegar a las personas que atendéis? Os puedo enviar la propuesta. ¡Gracias!" : "Us encaixaria fer-ho arribar a les persones que ateneu? Us puc enviar la proposta. Gràcies!"}`
    };
    if (k === "seguiment") r = {
      assumpte: t === "S" ? "Escoles a taula! · " + CLUB.curt : (es ? `${progNom} · ${CLUB.curt}` : `${progNom} · ${CLUB.curt}`),
      cos: es ? `${hola}\n\nHace unos días os escribí para presentaros ${cosa}. ¿Habéis podido mirarlo?\n\nSi os va bien, os llamo esta semana o quedamos cuando os vaya mejor.\n\n${adeu}\n${firma}`
        : `${hola}\n\nFa uns dies us vaig escriure per presentar-vos ${cosa}. Ho heu pogut mirar?\n\nSi us va bé, us truco aquesta setmana o quedem quan us vagi millor.\n\n${adeu}\n${firma}`,
      wa: es ? `Hola${nom ? " " + nom : ""}, soy ${ctx.remitent} del ${CLUB.curt}. ¿Pudisteis mirar ${cosa}? Si os va bien, os llamo esta semana.`
        : `Hola${nom ? " " + nom : ""}, sóc ${ctx.remitent} del ${CLUB.curt}. Heu pogut mirar ${cosa}? Si us va bé, us truco aquesta setmana.`
    };
    if (k === "proposta") r = {
      assumpte: es ? `Propuesta para ${ent} · ${CLUB.curt}` : `Proposta per a ${ent} · ${CLUB.curt}`,
      cos: es ? `${hola}\n\nTal como os comenté, os envío la propuesta para ${ent}, con ${cosa} y cómo lo podemos hacer.\n\nCualquier duda, me decís.\n\n${adeu}\n${firma}`
        : `${hola}\n\nTal com us vaig comentar, us envio la proposta per a ${ent}, amb ${cosa} i com ho podem fer.\n\nQualsevol dubte, em dieu.\n\n${adeu}\n${firma}`
    };
    if (k === "gracies") r = {
      assumpte: es ? `Gracias por recibirnos · ${CLUB.curt}` : `Gràcies per rebre'ns · ${CLUB.curt}`,
      cos: es ? `${hola}\n\nGracias por vuestro tiempo. Como quedamos, os preparo la propuesta y os la envío en los próximos días.\n\nCualquier cosa, aquí me tenéis.\n\n${adeu}\n${firma}`
        : `${hola}\n\nGràcies pel vostre temps. Tal com vam quedar, us preparo la proposta i us l'envio els propers dies.\n\nQualsevol cosa, aquí em teniu.\n\n${adeu}\n${firma}`
    };
  }
  if (!r) r = { assumpte: "", cos: "" };
  if (!r.wa) r.wa = r.cos.replace(firma, firmaWa).replace(/:\n\n/, ",\n\n");
  return r;
}
