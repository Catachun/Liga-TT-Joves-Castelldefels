import React, { useEffect, useMemo, useState, useRef } from "react";
import {
  collection,
  doc,
  onSnapshot,
  query,
  orderBy,
  where,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  runTransaction,
  addDoc,
  deleteDoc,
  writeBatch,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
} from "firebase/firestore";
import { ref, uploadString, getDownloadURL } from "firebase/storage";
import { db, storage } from "./firebase";
import { useLang, LangProvider } from "./i18n";
import Cromo from "./Cromo";
import { getFaq, FAQ_TITLE } from "./faq";
import { similarEmailPlayers, maskEmail, normEmail, duplicateCandidates, playersWithoutEmail, mergePlayerStats, similarNamePlayers, searchPlayersByName } from "./dedupe";
import { eloSeries, headToHead, summary as statsSummary } from "./stats";
import { nextFor, nowPlaying, pendingMatches, recentResults, liveJornada } from "./live";
import { adminWrite, upd as opUpd, del as opDel, add as opAdd } from "./adminApi";
import { fullPlan, estimateFormat, swissRoundsThatFit, MIN_TABLES, MAX_TABLES } from "./recommend";
import { MAX_PARTICIPANTS, FINAL_SPOTS, MAX_WAITLIST, VENUES, JORNADA_PRICE, TABLES_AVAILABLE, AFI_LICENSE_PRICE, JOTFORM_FEDERATION_URL, resolvePin, scheduleForDate } from "./config";
import {
  ELO_START,
  uid,
  slugEmail,
  calcELO,
  peakEloFor,
  DIVISIONS,
  divisionFor,
  makeGroups,
  roundRobin,
  groupStandings,
  swissStandings,
  groupComplete,
  buildLevelGroups,
  buildBracket,
  balanceBrackets,
  propagateBracket,
  bracketRoundName,
  generateSwissRound,
  computePodium,
  applyJornadaResults,
  recommendTournament,
  scheduleGroups,
  estimateMinutes,
  BADGE_ICONS,
  BADGE_POINTS,
  computeBadges,
  SEASON_AWARD_BONUS,
  computeSeasonReset,
} from "./elo";

// Badge keys in elo.js (first_win, six_hundred, clean_sweep, elite700) don't
// all match their i18n slug (badge_firstwin_*, badge_600_*, badge_cleansweep_*,
// badge_700_*) — this maps the internal key to the right translation suffix.
const BADGE_I18N_KEY = {
  first_win: "firstwin",
  six_hundred: "600",
  clean_sweep: "cleansweep",
  elite700: "700",
};
const badgeI18nKey = (key) => BADGE_I18N_KEY[key] || key;

// ---------------------------------------------------------------------------
// Local storage hooks
// ---------------------------------------------------------------------------
function usePersistedPlayer() {
  const [player, setPlayerState] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("ttj_player") || "null");
    } catch {
      return null;
    }
  });
  const setPlayer = (p) => {
    setPlayerState(p);
    if (p) localStorage.setItem("ttj_player", JSON.stringify(p));
    else localStorage.removeItem("ttj_player");
  };
  return [player, setPlayer];
}

function useAdminMode() {
  const [admin, setAdminState] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem("ttj_admin") || "null");
    } catch {
      return null;
    }
  });
  const setAdmin = (a) => {
    setAdminState(a);
    if (a) sessionStorage.setItem("ttj_admin", JSON.stringify(a));
    else sessionStorage.removeItem("ttj_admin");
  };
  return [admin, setAdmin];
}

// ---------------------------------------------------------------------------
// Firestore live data
// ---------------------------------------------------------------------------
function usePlayers() {
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "players"), (snap) => {
      setPlayers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return unsub;
  }, []);
  return { players, loading };
}

// Live window: jornadas from ~30 days ago onward, ordered by date ascending.
// Historic (older) jornadas are fetched on demand to cap Firestore reads.
function useJornadas() {
  const [jornadas, setJornadas] = useState([]);
  const [historic, setHistoric] = useState([]);
  const [historicLoaded, setHistoricLoaded] = useState(false);
  const [loading, setLoading] = useState(true);

  // Hi ha poques jornades (una per mes): les carreguem totes, així no desapareixen les antigues.
  useEffect(() => {
    const q = query(collection(db, "jornadas"), orderBy("date", "asc"));
    const unsub = onSnapshot(q, (snap) => {
      setJornadas(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return unsub;
  }, []);

  const loadHistoric = async () => {};

  const all = useMemo(() => {
    const map = new Map();
    [...historic, ...jornadas].forEach((j) => map.set(j.id, j));
    return Array.from(map.values()).sort((a, b) => (a.date > b.date ? 1 : -1));
  }, [jornadas, historic]);

  return { jornadas: all, loading, loadHistoric, historicLoaded };
}

// ---------------------------------------------------------------------------
// Selfie capture
// ---------------------------------------------------------------------------
function SelfieCapture({ value, onChange }) {
  const fileInputRef = useRef(null);

  // We used to build a live in-app camera preview with getUserMedia, but
  // that path is unreliable on iOS Safari (autoplay/ref-timing quirks mean
  // the preview can end up blank with the camera indicator on and no way
  // out). The native camera picker via a file input with capture="user" is
  // far more robust across iOS and Android, so we go straight to that.
  const openCamera = () => {
    fileInputRef.current?.click();
  };

  const onFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onChange(reader.result);
    reader.readAsDataURL(file);
  };

  return (
    <div className="selfie-capture">
      {value ? (
        <img src={value} alt="selfie" className="selfie-preview" onClick={openCamera} />
      ) : (
        <button type="button" className="selfie-btn" onClick={openCamera}>
          🤳
        </button>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="user"
        style={{ display: "none" }}
        onChange={onFile}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Login / family profile flow
// ---------------------------------------------------------------------------

function pickNextJornada(jornadas) {
  const today = new Date().toISOString().slice(0, 10);
  return (jornadas || [])
    .filter((x) => x.status === "inscripcio" && !x.isTest && (x.date || "") >= today)
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""))[0];
}

export function LoginScreen({ onLogin, jornadas }) {
  const { t, lang, setLang } = useLang();
  const [step, setStep] = useState("welcome"); // welcome -> email -> picker|new
  const [clubMember, setClubMember] = useState(false);
  const [joinNow, setJoinNow] = useState(true);
  const [mode, setMode] = useState("new"); // new = vull apuntar-me, have = ja tinc perfil
  const [done, setDone] = useState(null); // { player, joined }
  const [showPhoto, setShowPhoto] = useState(false);
  const nextJ = pickNextJornada(jornadas);
  const nextJLocale = lang === "ca" ? "ca-ES" : lang === "es" ? "es-ES" : "en-GB";
  const nextJDate = nextJ ? new Date(nextJ.date + "T00:00:00").toLocaleDateString(nextJLocale, { weekday: "long", day: "numeric", month: "long" }) : "";
  const nextJSchedule = nextJ ? nextJ.schedule || scheduleForDate(nextJ.date) : null;
  const nextJVenue = nextJ ? VENUES[nextJ.venueKey] || VENUES.joves : null;
  const nextJFull = nextJ ? (nextJ.participants || []).length >= MAX_PARTICIPANTS : false;
  const canJoinNow = !!nextJ && !nextJ.isFinal && !nextJFull;
  const [email, setEmail] = useState("");
  const [familyMembers, setFamilyMembers] = useState([]);
  const [allPlayersLogin, setAllPlayersLogin] = useState([]);
  const [hints, setHints] = useState([]);
  const [nameSearch, setNameSearch] = useState("");
  const [loginSearch, setLoginSearch] = useState("");
  const [dupMatches, setDupMatches] = useState([]);
  const [loading, setLoading] = useState(false);

  const [name, setName] = useState("");
  const [selfie, setSelfie] = useState(null);
  const [consent, setConsent] = useState(false);
  const [federatNumber, setFederatNumber] = useState("");
  const [noFederat, setNoFederat] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (step !== "name" || allPlayersLogin.length) return;
    getDocs(collection(db, "players"))
      .then((snap) => setAllPlayersLogin(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch(() => setError(t("err_connection")));
  }, [step]);

  const loadFamily = async () => {
    if (!email.trim()) return;
    setLoading(true);
    setError("");
    try {
      const norm = (x) => (x || "").replace(/\s+/g, "").toLowerCase();
      const want = norm(email);
      const snap = await getDocs(collection(db, "players"));
      const everyone = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const members = everyone.filter((p) => p.active !== false && norm(p.familyEmail) === want);
      setFamilyMembers(members);
      setAllPlayersLogin(everyone);
      setHints(members.length ? [] : similarEmailPlayers(email, everyone));
      // «Ja tinc perfil» i no el trobem: no el portem a crear un perfil nou sense avisar
      setStep(members.length ? "picker" : mode === "have" ? "notfound" : "new");
    } catch {
      setError(t("err_connection"));
    }
    setLoading(false);
  };

  const pickMember = async (m) => {
    if (mode === "new" && canJoinNow && !(nextJ.participants || []).some((p) => p.playerId === m.id)) {
      setLoading(true);
      try {
        await updateDoc(doc(db, "jornadas", nextJ.id), {
          participants: arrayUnion({ playerId: m.id, confirmed: true, paid: false, joinedAt: Date.now() }),
        });
        setLoading(false);
        setDone({ player: m, joined: true });
        return;
      } catch {
        setLoading(false);
      }
    }
    onLogin(m);
  };

  const submitNewProfile = async (skipDupCheck = false) => {
    if (!name.trim() || !email.trim()) {
      setError(t("err_name_email"));
      return;
    }
    if (selfie && !consent) {
      setError(t("err_consent_required"));
      return;
    }
    if (!noFederat && !clubMember && !federatNumber.trim()) {
      setError(t("err_federat_required"));
      return;
    }
    setLoading(true);
    setError("");
    try {
      // avís si ja hi ha un jugador amb un nom igual o molt semblant (evita perfils duplicats)
      if (!skipDupCheck) {
        const allSnap = await getDocs(collection(db, "players"));
        const found = similarNamePlayers(name, allSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
        if (found.length) { setDupMatches(found); setLoading(false); return; }
      }
      setDupMatches([]);
      const selfieUrl = selfie ? await shrinkDataUrl(selfie) : null;
      const newPlayer = {
        name: name.trim(),
        familyEmail: email.trim().toLowerCase(),
        selfieUrl,
        consent: !!selfie && consent,
        federatNumber: noFederat || clubMember ? null : federatNumber.trim(),
        federat: !noFederat && !clubMember,
        ...(clubMember && !noFederat ? { federationRequestStatus: "club" } : {}),
        club: "",
        hand: "dreta",
        style: "allround",
        elo: ELO_START,
        peakElo: ELO_START,
        wins: 0,
        losses: 0,
        played: 0,
        earnedBadges: [],
        matchHistory: [],
        opponents: [],
        seasonAwards: [],
        active: true,
        createdAt: serverTimestamp(),
      };
      const docRef = await addDoc(collection(db, "players"), newPlayer);
      if (joinNow && canJoinNow) {
        try {
          await updateDoc(doc(db, "jornadas", nextJ.id), {
            participants: arrayUnion({ playerId: docRef.id, confirmed: true, paid: false, joinedAt: Date.now() }),
          });
        } catch {
          // el perfil ja està creat; es podrà apuntar des de la jornada
        }
      }
      const created = { id: docRef.id, ...newPlayer };
      if (joinNow && canJoinNow) setDone({ player: created, joined: true });
      else onLogin(created);
    } catch {
      setError(t("err_connection"));
    }
    setLoading(false);
  };

  return (
    <div className="login-screen">
      <div className="lang-switch">
        {["ca", "es", "en"].map((l) => (
          <button key={l} className={lang === l ? "active" : ""} onClick={() => setLang(l)}>
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      <h1>{t("login_title")}</h1>
      <p className="club-name">{t("club")}</p>

      {!done && step === "welcome" && (
        <div className="login-step welcome-card">
          <p className="welcome-what">{t("welcome_what")}</p>
          {nextJ && (
            <div className="welcome-jornada">
              <div className="welcome-date">{nextJDate}</div>
              <div className="welcome-meta">
                {t("next_jornada_open", { opening: nextJSchedule.opening, start: nextJSchedule.start })} · {nextJVenue.name}
              </div>
              <div className="welcome-meta">{t("welcome_price", { price: JORNADA_PRICE })}</div>
              <div className="welcome-spots">{t("next_jornada_spots", { n: (nextJ.participants || []).length, max: MAX_PARTICIPANTS })}</div>
            </div>
          )}
          <p className="hint">{t("welcome_steps")}</p>
          <button onClick={() => { setMode("new"); setStep("name"); }}>{nextJ && canJoinNow ? t("welcome_cta") : t("welcome_no_jornada_cta")}</button>
          <button className="secondary" onClick={() => { setMode("have"); setStep("name"); }}>{t("welcome_have_profile")}</button>
        </div>
      )}

      {done && (
        <div className="login-step welcome-card">
          <h2>{t("done_title", { name: done.player.name })}</h2>
          {nextJ && <p className="welcome-what">{t("done_see_you", { date: nextJDate, start: nextJSchedule.start, venue: nextJVenue.name, price: JORNADA_PRICE })}</p>}
          <button onClick={() => onLogin(done.player)}>{t("done_enter")}</button>
        </div>
      )}

      {!done && step === "name" && (
        <div className="login-step">
          <h2>{t("login_name_title")}</h2>
          <input
            type="text"
            autoFocus
            autoComplete="off"
            placeholder={t("login_name_ph2")}
            value={loginSearch}
            onChange={(e) => setLoginSearch(e.target.value)}
          />
          {error && <p className="error">{error}</p>}
          {loginSearch.trim().length >= 2 && (
            <div className="family-list">
              {searchPlayersByName(loginSearch, allPlayersLogin).map((m) => (
                <button key={m.id} className="family-member" disabled={loading} onClick={() => pickMember(m)}>
                  {(m.selfieUrl || m.photoURL) && <img src={m.selfieUrl || m.photoURL} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                  <span style={{ flex: 1, textAlign: "left" }}>{m.name}</span>
                  <small>{m.played ? t("login_name_matches", { n: m.played }) : ""}</small>
                </button>
              ))}
              {!searchPlayersByName(loginSearch, allPlayersLogin).length && allPlayersLogin.length > 0 && (
                <p className="hint">{t("login_name_none")}</p>
              )}
            </div>
          )}
          <p className="hint">{t("login_name_hint")}</p>
          <button className="secondary" onClick={() => setStep("email")}>{t("login_name_use_email")}</button>
          <button className="secondary" onClick={() => { setMode("new"); setStep("email"); }}>{t("login_name_new")}</button>
        </div>
      )}

      {!done && step === "email" && (
        <div className="login-step">
          <input
            type="email"
            placeholder={t("login_email_ph")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className="hint">{t("family_hint")}</p>
          {error && <p className="error">{error}</p>}
          <button disabled={loading} onClick={loadFamily}>
            {loading ? t("entering") : t("continue_btn")}
          </button>
        </div>
      )}

      {!done && step === "notfound" && (
        <div className="login-step">
          <h2>{t("nf_title")}</h2>
          <p className="hint">{t("nf_text", { email: email.trim() })}</p>
          {hints.length > 0 && (
            <div className="notify-banner">
              <p className="hint small"><strong>{t("nf_similar")}</strong></p>
              {hints.map((p) => (
                <p key={p.id} className="hint small">{p.name} · {maskEmail(p.familyEmail)}</p>
              ))}
              <p className="hint small">{t("nf_try_those")}</p>
            </div>
          )}
          <input
            type="text"
            placeholder={t("nf_search_ph")}
            value={nameSearch}
            onChange={(e) => setNameSearch(e.target.value)}
          />
          {nameSearch.trim().length >= 2 && (
            <div className="family-list">
              {allPlayersLogin
                .filter((p) => p.active !== false && normEmail(p.name).includes(normEmail(nameSearch)))
                .slice(0, 6)
                .map((p) => (
                  <div key={p.id} className="family-member nf-row">
                    <span style={{ flex: 1, textAlign: "left" }}>{p.name}</span>
                    <small>{maskEmail(p.familyEmail)}</small>
                  </div>
                ))}
            </div>
          )}
          <button onClick={() => { setStep("email"); setNameSearch(""); }}>{t("nf_try_again")}</button>
          <button className="secondary" onClick={() => { setMode("new"); setStep("new"); }}>{t("nf_create")}</button>
        </div>
      )}

      {!done && step === "picker" && (
        <div className="login-step">
          <h2>{mode === "new" ? t("picker_title_join") : t("family_picker_title")}</h2>
          <div className="family-list">
            {familyMembers.map((m) => (
              <button key={m.id} className="family-member" disabled={loading} onClick={() => pickMember(m)}>
                {(m.selfieUrl || m.photoURL) && <img src={m.selfieUrl || m.photoURL} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                <span style={{ flex: 1, textAlign: "left" }}>{m.name}</span>
                {nextJ && (nextJ.participants || []).some((p) => p.playerId === m.id) && <small style={{ color: "#3ecf6e" }}>{t("picker_joined")}</small>}
              </button>
            ))}
          </div>
          <p className="hint">{t("picker_hint")}</p>
          {familyMembers.length < 5 ? (
            <button onClick={() => setStep("new")}>
              {t("add_family_member")}
            </button>
          ) : (
            <p className="hint">{t("max_family_reached")}</p>
          )}
        </div>
      )}

      {!done && step === "new" && (
        <div className="login-step">
          <h2>{t("new_profile_title")}</h2>
          {hints.length > 0 && (
            <div className="notify-banner">
              <p className="hint small"><strong>{t("nf_similar")}</strong></p>
              {hints.map((p) => (
                <p key={p.id} className="hint small">{p.name} · {maskEmail(p.familyEmail)}</p>
              ))}
              <button className="secondary" onClick={() => setStep("email")}>{t("nf_try_again")}</button>
            </div>
          )}
          <input
            type="text"
            placeholder={t("login_name_ph")}
            value={name}
            onChange={(e) => { setName(e.target.value); setDupMatches([]); }}
          />
          {dupMatches.length > 0 && (
            <div className="notify-banner dup-card">
              <p className="hint"><strong>{t("dup_title")}</strong></p>
              {dupMatches.map((m) => (
                <button key={m.id} className="family-member" disabled={loading} onClick={() => pickMember(m)}>
                  <span style={{ flex: 1, textAlign: "left" }}>{m.name}</span>
                  <small>{m.played ? t("login_name_matches", { n: m.played }) : ""}</small>
                </button>
              ))}
              <p className="hint small">{t("dup_yes_hint")}</p>
              <button className="secondary" disabled={loading} onClick={() => submitNewProfile(true)}>{t("dup_no")}</button>
            </div>
          )}
          {canJoinNow && (
            <label className="checkbox-line">
              <input type="checkbox" checked={joinNow} onChange={(e) => setJoinNow(e.target.checked)} />
              {t("join_with_profile", { date: nextJDate })}
            </label>
          )}

          <div className="federat-field">
            <label>{t("reg_federat_label")}</label>
            <input
              type="text"
              placeholder={t("reg_federat_ph")}
              value={federatNumber}
              disabled={noFederat || clubMember}
              onChange={(e) => setFederatNumber(e.target.value)}
            />
            <label className="checkbox-line">
              <input
                type="checkbox"
                checked={noFederat}
                onChange={(e) => {
                  setNoFederat(e.target.checked);
                  if (e.target.checked) { setFederatNumber(""); setClubMember(false); }
                }}
              />
              {t("reg_no_federat")}
            </label>
            {!noFederat && (
              <>
                <label className="checkbox-line">
                  <input
                    type="checkbox"
                    checked={clubMember}
                    onChange={(e) => {
                      setClubMember(e.target.checked);
                      if (e.target.checked) setFederatNumber("");
                    }}
                  />
                  {t("reg_club_member")}
                </label>
                {clubMember && <p className="hint small">{t("reg_club_member_hint")}</p>}
              </>
            )}
            {noFederat && (
              <div className="notify-banner">
                <p className="hint small">
                  {t("reg_federat_notice", { price: AFI_LICENSE_PRICE, jornadaPrice: JORNADA_PRICE })}
                </p>
                <a
                  className="smallbtn"
                  href={JOTFORM_FEDERATION_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("reg_federat_jotform_btn")}
                </a>
              </div>
            )}
          </div>

          {!showPhoto && !selfie ? (
            <button type="button" className="secondary" onClick={() => setShowPhoto(true)}>{t("add_photo_optional")}</button>
          ) : (
            <>
              <SelfieCapture value={selfie} onChange={setSelfie} />
              <p className="selfie-cta">{t("login_selfie_cta")}</p>
            </>
          )}
          {selfie && (
            <>
              <label className="checkbox-line">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                {t("login_consent")}
              </label>
              <p className="hint small">{t("login_consent_minor")}</p>
            </>
          )}
          {error && <p className="error">{error}</p>}
          <button disabled={loading} onClick={submitNewProfile}>
            {loading ? t("entering") : t("create_profile_btn")}
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ranking tab
// ---------------------------------------------------------------------------
export function RankingTab({ players, jornadas = [] }) {
  const { t } = useLang();
  // live (provisional) ranking: replay the matches of the jornada in progress on top of the official ELO
  const liveJ = jornadas.find((j) => !j.isTest && !["inscripcio", "tancada"].includes(j.status));
  let liveInfo = null;
  if (liveJ) {
    try {
      const { updates } = applyJornadaResults(liveJ, players, { noBadges: true });
      if (Object.keys(updates).length) liveInfo = updates;
    } catch (e) { liveInfo = null; }
  }
  const livePlayers = liveInfo
    ? players.map((p) => (liveInfo[p.id] ? { ...p, delta: Math.round(liveInfo[p.id].elo - (p.elo ?? ELO_START)), elo: liveInfo[p.id].elo } : p))
    : players;
  const [filterClub, setFilterClub] = useState("");
  const [filterHand, setFilterHand] = useState("");
  const [filterStyle, setFilterStyle] = useState("");
  const [showCalc, setShowCalc] = useState(false);
  const [calcRivalId, setCalcRivalId] = useState("");
  const [viewId, setViewId] = useState(null);

  const active = livePlayers.filter((p) => p.active !== false).sort((a, b) => (b.elo || ELO_START) - (a.elo || ELO_START));
  const clubs = Array.from(new Set(players.map((p) => p.club).filter(Boolean)));

  const filtered = active.filter((p) => {
    if (filterClub && p.club !== filterClub) return false;
    if (filterHand && (p.hand || p.ma) !== filterHand) return false;
    if (filterStyle && (p.style || p.estil) !== filterStyle) return false;
    return true;
  });

  const hasPlayed = (p) => (p.played || 0) > 0 || p.delta != null;
  const rankedList = filtered.filter(hasPlayed);
  const unrankedList = filtered.filter((p) => !hasPlayed(p));

  const noFilter = !filterClub && !filterHand && !filterStyle;
  const podium = noFilter && rankedList.length >= 3 ? rankedList.slice(0, 3) : [];
  const listStart = podium.length;

  const stats = {
    players: active.length,
    matches: active.reduce((s, p) => s + (p.played || 0), 0) / 2,
    avgElo: active.length ? Math.round(active.reduce((s, p) => s + (p.elo || ELO_START), 0) / active.length) : 0,
  };

  return (
    <div className="ranking-tab">
      <div className="tab-header">
        <h2>{t("ranking_title")}</h2>
        <button onClick={() => setShowCalc(true)}>{t("calc_btn")}</button>
      </div>
      {podium.length === 3 && (
        <div className="podium">
          {[1, 0, 2].map((idx) => {
            const p = podium[idx];
            const dv = divisionFor(p.elo || ELO_START);
            return (
              <div key={p.id} className={`fcard fcard-${idx + 1}`} onClick={() => setViewId(p.id)}>
                <div className="fcard-top"><b>{Math.round(p.elo || ELO_START)}</b><span>{dv.icon}</span></div>
                <SafeImg src={p.selfieUrl || p.photoURL} name={p.name} className="fcard-photo" />
                <div className="fcard-name">{p.name}</div>
                <div className="fcard-pos">#{idx + 1}</div>
              </div>
            );
          })}
        </div>
      )}
      {liveInfo && <p className="hint small">🔴 En directe: ranking provisional amb els resultats de «{liveJ.name}». Serà oficial quan es tanqui la jornada.</p>}

      <details className="division-ladder">
        <summary>{t("ranking_ladder_title")}</summary>
        <p className="hint">{t("ranking_ladder_desc")}</p>
        {DIVISIONS.map((d, idx) => {
          const n = active.filter((p) => divisionFor(p.elo || ELO_START).key === d.key).length;
          const label = d.min === -Infinity ? `< ${DIVISIONS[idx - 1].min}` : `≥ ${d.min}`;
          return (
            <div key={d.key} className={`ladder-row ladder-${d.key}`}>
              <span className="ladder-icon">{d.icon}</span>
              <span className="ladder-name">{t(`division_${d.key}`)}</span>
              <span className="ladder-elo">{label}</span>
              <span className="ladder-count">{n} {t("ranking_ladder_players")}</span>
            </div>
          );
        })}
      </details>

      <div className="stats-bar">
        <div><b>{stats.players}</b> {t("stats_players")}</div>
        <div><b>{Math.round(stats.matches)}</b> {t("stats_matches")}</div>
        <div><b>{stats.avgElo}</b> {t("stats_avgelo")}</div>
      </div>

      <div className="filters">
        <select value={filterClub} onChange={(e) => setFilterClub(e.target.value)}>
          <option value="">{t("filter_clubs")}</option>
          {clubs.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select value={filterHand} onChange={(e) => setFilterHand(e.target.value)}>
          <option value="">{t("filter_hands")}</option>
          <option value="dreta">{t("ma_dreta")}</option>
          <option value="esquerra">{t("ma_esquerra")}</option>
        </select>
        <select value={filterStyle} onChange={(e) => setFilterStyle(e.target.value)}>
          <option value="">{t("filter_styles")}</option>
          <option value="allround">{t("estil_allround")}</option>
          <option value="atac">{t("estil_atac")}</option>
          <option value="defensiu">{t("estil_defensiu")}</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="empty">{active.length ? t("no_match_filter") : t("no_players")}</p>
      ) : (
        <ol className="ranking-list">
          {rankedList.slice(listStart).map((p, i0) => {
            const i = i0 + listStart;
            const div = divisionFor(p.elo || ELO_START);
            return (
              <li key={p.id} className="ranking-row" style={{ cursor: "pointer" }} onClick={() => setViewId(p.id)}>
                <span className="pos">{i + 1}</span>
                <SafeImg src={p.selfieUrl || p.photoURL} name={p.name} className="avatar" />
                <span className="name">{p.name}{p.nickname ? <span className="nick"> "{p.nickname}"</span> : null}</span>
                <span className="division">{div.icon}</span>
                <span className="elo">{Math.round(p.elo || ELO_START)}{liveInfo && p.delta ? <small style={{ color: p.delta > 0 ? "#1e8e3e" : "#c0392b", marginLeft: 4 }}>{p.delta > 0 ? "▲" : "▼"}{Math.abs(p.delta)}</small> : null}</span>
              </li>
            );
          })}
        </ol>
      )}

      {unrankedList.length > 0 && (
        <details className="unranked">
          <summary>{unrankedList.length} jugadors encara sense partits oficials (no puntuen al rànquing)</summary>
          <ul className="ranking-list unranked-list">
            {unrankedList.map((p) => (
              <li key={p.id} className="ranking-row" style={{ cursor: "pointer" }} onClick={() => setViewId(p.id)}>
                <span className="pos">–</span>
                <SafeImg src={p.selfieUrl || p.photoURL} name={p.name} className="avatar" />
                <span className="name">{p.name}{p.nickname ? <span className="nick"> "{p.nickname}"</span> : null}</span>
                <span className="elo">{Math.round(p.elo || ELO_START)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {viewId && (() => {
        const vp = players.find((x) => x.id === viewId);
        if (!vp) return null;
        const lp = livePlayers.find((x) => x.id === viewId) || vp;
        const vdiv = divisionFor(lp.elo || ELO_START);
        const vb = vp.earnedBadges || [];
        const hist = (vp.matchHistory || []).slice().reverse();
        const nameOf = (id) => players.find((x) => x.id === id)?.name || "?";
        return (
          <div className="modal-overlay" onClick={() => setViewId(null)}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <button className="ghost modal-close" onClick={() => setViewId(null)}>✕ {t("calc_close")}</button>
              <div className="perfil-header" style={{ textAlign: "center" }}>
                <SafeImg src={vp.selfieUrl || vp.photoURL} name={vp.name} className="perfil-avatar" />
                <h2>{vp.name}{vp.nickname ? <span className="nick"> "{vp.nickname}"</span> : null}</h2>
                <p className="division-badge">{vdiv.icon} {t(`division_${vdiv.key}`)}</p>
                <p className="elo-line">{Math.round(lp.elo || ELO_START)} ELO · {t("peak_elo")}: {Math.round(peakEloFor(lp))}</p>
              </div>
              <div className="stats-row">
                <div><b>{vp.played || 0}</b> {t("matches_label")}</div>
                <div><b>{vp.wins || 0}</b> {t("victories")}</div>
                <div><b>{vp.losses || 0}</b> {t("defeats")}</div>
              </div>
              <div className="badges-box">
                <h4>{t("badges_title")} ({vb.length})</h4>
                {vb.length === 0 ? <p className="empty">Encara no té insígnies.</p> : (
                  <div className="badges-grid">
                    {vb.filter((k) => BADGE_ICONS[k]).map((key) => (
                      <div key={key} className="badge earned" title={t(`badge_${badgeI18nKey(key)}_desc`)}>
                        <span className="badge-icon">{BADGE_ICONS[key]}</span>
                        <span className="badge-name">{t(`badge_${badgeI18nKey(key)}_name`)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <ProfileStats player={vp} players={players} />
              <div className="history-box">
                <h4>{t("history_title")}</h4>
                {hist.length === 0 ? <p className="empty">{t("history_empty")}</p> : (
                  <ul className="history-list">
                    {hist.map((m, i) => {
                      const d = Math.round((m.eloAfter ?? 0) - (m.eloBefore ?? 0));
                      return (
                        <li key={i} className={m.result === "win" ? "win" : "loss"}>
                          <span className="hres">{m.result === "win" ? "V" : "D"}</span>
                          <span className="hmid">
                            <div className="hopp">{nameOf(m.opponentId)}</div>
                            {(m.sets || []).length > 0 && <small className="muted">{m.sets.map((x) => `${x.a}-${x.b}`).join(", ")}</small>}
                          </span>
                          <span className="hright">
                            <div className="hscore">{m.s1}-{m.s2}</div>
                            {m.eloAfter != null && <div className={"helo " + (d >= 0 ? "up" : "down")}>{d >= 0 ? "+" : ""}{d}</div>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {showCalc && (
        <div className="modal-overlay" onClick={() => setShowCalc(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{t("calc_title")}</h3>
            <select value={calcRivalId} onChange={(e) => setCalcRivalId(e.target.value)}>
              <option value="">{t("calc_rival")}</option>
              {active.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({Math.round(p.elo || ELO_START)})</option>
              ))}
            </select>
            <button onClick={() => setShowCalc(false)}>{t("calc_close")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Jornades tab (list) + detail
// ---------------------------------------------------------------------------
export function JornadesCalendar({ jornadas, onPick }) {
  const { lang } = useLang();
  const loc = lang === "es" ? "es-ES" : lang === "en" ? "en-GB" : "ca-ES";
  const sorted = jornadas.slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const todayStr = new Date().toISOString().slice(0, 10);
  const first = sorted.find((j) => (j.date || "") >= todayStr) || sorted[sorted.length - 1];
  const [ym, setYm] = useState(() => {
    const d = (first?.date || todayStr).slice(0, 7).split("-");
    return { y: +d[0], m: +d[1] - 1 };
  });
  const byDate = {};
  jornadas.forEach((j) => { if (j.date) (byDate[j.date] = byDate[j.date] || []).push(j); });
  const daysInMonth = new Date(ym.y, ym.m + 1, 0).getDate();
  const offset = (new Date(ym.y, ym.m, 1).getDay() + 6) % 7; // Monday first
  const cells = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const pad = (n) => String(n).padStart(2, "0");
  const move = (d) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() }; });
  const monthLabel = new Date(ym.y, ym.m, 1).toLocaleDateString(loc, { month: "long", year: "numeric" });
  const wd = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc, { weekday: "narrow" }));
  const inMonth = sorted.filter((j) => (j.date || "").startsWith(`${ym.y}-${pad(ym.m + 1)}`));
  return (
    <div className="calendar-box">
      <div className="calendar-nav">
        <button className="smallbtn" onClick={() => move(-1)}>‹</button>
        <span className="calendar-month">{monthLabel}</span>
        <button className="smallbtn" onClick={() => move(1)}>›</button>
      </div>
      <div className="calendar-grid calendar-weekdays">{wd.map((w, i) => <span key={i}>{w}</span>)}</div>
      <div className="calendar-grid">
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="calendar-cell empty" />;
          const ds = `${ym.y}-${pad(ym.m + 1)}-${pad(d)}`;
          const js = byDate[ds];
          return (
            <div key={i} className={`calendar-cell${js ? " has-jornada" : ""}${ds === todayStr ? " today" : ""}`} onClick={js ? () => onPick(js[0].id) : undefined}>
              {d}{js && <span className="calendar-dot" />}
            </div>
          );
        })}
      </div>
      <ul className="jornada-list" style={{ marginTop: 12 }}>
        {inMonth.map((j) => (
          <li key={j.id} className="jornada-row" onClick={() => onPick(j.id)}>
            <span className="jornada-name">{j.name}</span>
            <span className="jornada-date">{j.date}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function JornadesTab({ player, players, jornadas, loadHistoric, admin }) {
  const { t } = useLang();
  const [selected, setSelected] = useState(null);
  const [view, setView] = useState("list");
  const [newForm, setNewForm] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [venue, setVenue] = useState("joves");
  const [isTest, setIsTest] = useState(false);
  const [isFinal, setIsFinal] = useState(false);

  if (selected) {
    const j = jornadas.find((x) => x.id === selected) || selected;
    return (
      <JornadaDetail
        jornada={j}
        player={player}
        players={players}
        admin={admin}
        onBack={() => setSelected(null)}
      />
    );
  }

  const createJornada = async () => {
    if (!name.trim() || !date) return;
    if (isTest && !window.confirm(t("confirm_test_jornada"))) return;
    const schedule = scheduleForDate(date);
    try {
      await adminWrite(admin, [opAdd("jornadas", {
        name: name.trim(),
        date,
        venueKey: venue,
        isTest,
        isFinal,
        status: "inscripcio",
        schedule,
        participants: [],
        waitlist: [],
      }, { ts: ["createdAt"] })]);
    } catch (e) {
      alert("No s'ha pogut crear: " + (e?.message || e));
      return;
    }
    setNewForm(false);
    setName("");
    setDate("");
    setIsTest(false);
    setIsFinal(false);
  };

  return (
    <div className="jornades-tab">
      <div className="tab-header">
        <h2>{t("jornades_title")}</h2>
        <div className="view-switch">
          <button className={view === "list" ? "active" : ""} onClick={() => setView("list")}>{t("view_list")}</button>
          <button className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")}>{t("view_calendar")}</button>
        </div>
        {admin?.type === "master" && (
          <button onClick={() => setNewForm(true)}>{t("new_jornada")}</button>
        )}
      </div>

      {newForm && (
        <div className="modal-overlay" onClick={() => setNewForm(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <label>{t("jornada_name_label")}</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("new_jornada_prompt")} />
            <label>{t("jornada_date_label")}</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <label>{t("jornada_venue_label")}</label>
            <select value={venue} onChange={(e) => setVenue(e.target.value)}>
              {Object.entries(VENUES).map(([key, v]) => (
                <option key={key} value={key}>{v.name}</option>
              ))}
            </select>
            <label className="checkbox-line">
              <input type="checkbox" checked={isTest} onChange={(e) => setIsTest(e.target.checked)} />
              {t("jornada_test_label")}
            </label>
            <label className="checkbox-line">
              <input type="checkbox" checked={isFinal} onChange={(e) => setIsFinal(e.target.checked)} />
              {t("jornada_final_label")}
            </label>
            <button onClick={createJornada}>{t("create_jornada_btn")}</button>
          </div>
        </div>
      )}

      {view === "calendar" ? (
        <JornadesCalendar jornadas={jornadas} onPick={setSelected} />
      ) : jornadas.length === 0 ? (
        <p className="empty">{t("no_jornades")}</p>
      ) : (
        <ul className="jornada-list">
          {jornadas.map((j) => (
            <li key={j.id} className="jornada-row" onClick={() => setSelected(j.id)}>
              <span className="jornada-name">
                {j.name}{j.isTest ? t("tag_test") : ""}{j.isFinal ? t("tag_final") : ""}
              </span>
              <span className="jornada-date">{j.date}</span>
              <span className={`jornada-status status-${j.status}`}>
                {t(`status_${j.status === "grups_r1" ? "grups_r1" : j.status}`)}
              </span>
              <span className="jornada-count">
                {(j.participants || []).length} {t("inscrits_suffix")}
              </span>
            </li>
          ))}
        </ul>
      )}

    </div>
  );
}

// ---------------------------------------------------------------------------
// Jornada detail — registration, quota panel, formats, rounds, closing
// ---------------------------------------------------------------------------
const hoursText = (sch, t) => (sch.opening
  ? t("jr_hours_open", { opening: sch.opening, start: sch.start, end: sch.end })
  : t("jr_hours", { start: sch.start, end: sch.end }));

// L'admin canvia la data, l'horari i el responsable d'una jornada (p. ex. mourela al 30 de desembre).
function JornadaEditor({ admin, jornada }) {
  const { t } = useLang();
  const sch = jornada.schedule || scheduleForDate(jornada.date);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(jornada.date || "");
  const [opening, setOpening] = useState(sch.opening || "");
  const [start, setStart] = useState(sch.start || "");
  const [end, setEnd] = useState(sch.end || "");
  const [resp, setResp] = useState(jornada.responsible || "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!date) return;
    setBusy(true);
    try {
      await adminWrite(admin, [opUpd(`jornadas/${jornada.id}`, {
        date,
        responsible: resp.trim(),
        schedule: { ...(opening.trim() ? { opening: opening.trim() } : {}), start: start.trim(), ...(end ? { end: end.trim() } : {}) },
      })]);
      setOpen(false);
    } catch (e) { alert(e?.message || e); }
    setBusy(false);
  };
  if (!open) return <button className="secondary small" onClick={() => setOpen(true)}>✏️ {t("jr_edit")}</button>;
  return (
    <div className="jornada-editor">
      <h4>{t("jr_edit")}</h4>
      <label>{t("jr_date")} <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label>{t("schedule_opening")} <input type="text" placeholder="17:00" value={opening} onChange={(e) => setOpening(e.target.value)} /></label>
      <label>{t("jr_start")} <input type="text" placeholder="17:30" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      <label>{t("jr_end")} <input type="text" placeholder="20:30" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      <label>{t("jr_resp")} <input type="text" list="resp-list" placeholder="Albert Carmona" value={resp} onChange={(e) => setResp(e.target.value)} /></label>
      <datalist id="resp-list"><option value="Albert Carmona" /><option value="Lars van der Plasche" /><option value="David Garcia" /></datalist>
      <button disabled={busy} onClick={save}>{busy ? "…" : t("save")}</button>{" "}
      <button className="secondary" onClick={() => setOpen(false)}>{t("cancel")}</button>
    </div>
  );
}

const PLAN_NAMES = { grups: "Grups + Quadre Or/Plata", nivellats: "Grups nivellats", suis: "Sistema suís" };

export function JornadaDetail({ jornada, player, players, admin, onBack }) {
  const { t, lang } = useLang();
  const [phaseSel, setPhaseSel] = useState(null);
  // phases that already have data; the one in progress is shown by default, the others are read-only
  const PH = {
    ca: { grups: "Grups", grups2: "2a ronda", suis: "Suís", quadres: "Quadres", final: "Resultat final" },
    es: { grups: "Grupos", grups2: "2ª ronda", suis: "Suizo", quadres: "Cuadros", final: "Resultado final" },
    en: { grups: "Groups", grups2: "Round 2", suis: "Swiss", quadres: "Brackets", final: "Final result" },
  }[lang] || {};
  const phases = [
    (jornada.groups || []).length > 0 && "grups",
    (jornada.groupsR2 || []).length > 0 && "grups2",
    (jornada.swissRounds || []).length > 0 && "suis",
    jornada.bracketGold && "quadres",
    jornada.status === "tancada" && (jornada.podium || computePodium(jornada)) && "final",
  ].filter(Boolean);
  const activePhase = { grups: "grups", grups_r1: "grups", grups_r2: "grups2", suis: "suis", eliminatories: "quadres", tancada: "final" }[jornada.status];
  const view = phaseSel && phases.includes(phaseSel) ? phaseSel : activePhase;
  const live = view === activePhase; // only the phase in progress is editable
  const [busy, setBusy] = useState(false);
  const rec = recommendTournament((jornada.participants || []).length);
  const [bestOfSel, setBestOfSel] = useState(null); // null = follow the recommendation
  const [groupsSel, setGroupsSel] = useState(null);
  const [seedAdj, setSeedAdj] = useState({}); // manual level for the draw {playerId: number}
  const [pickOpen, setPickOpen] = useState(false);
  const [pickSel, setPickSel] = useState({});
  const [pickQ, setPickQ] = useState("");
  const [tablesSel, setTablesSel] = useState(null); // null = follow the recommendation
  const nPlayers = (jornada.participants || []).length;
  const plan = fullPlan({ n: Math.max(2, nPlayers), schedule: jornada.schedule || scheduleForDate(jornada.date), tablesChosen: tablesSel, numGroups: groupsSel });
  const [formatSel, setFormatSel] = useState(null); // null = follow the recommendation
  const bestOfChosen = bestOfSel ?? plan.bestOf;
  const groupsChosen = groupsSel ?? rec.numGroups;
  const tablesChosen = tablesSel ?? plan.tablesRec;
  const jornadaTables = jornada.tables || TABLES_AVAILABLE; // taules amb què es va muntar aquesta jornada
  const formatChosen = formatSel ?? plan.recommended;
  const chosenOpt = plan.options.find((o) => o.format === formatChosen) || plan.options[0];
  const setsChosen = bestOfSel ?? chosenOpt.bestOf;
  const nP = Math.max(2, nPlayers);
  const chosenRounds = formatChosen === "suis" ? swissRoundsThatFit(nP, tablesChosen, setsChosen, plan.minutes) : null;
  const chosenMinutes = formatChosen === "suis"
    ? chosenRounds * Math.ceil(Math.floor(nP / 2) / tablesChosen) * (setsChosen === 3 ? 10 : 14)
    : estimateFormat(formatChosen, nP, tablesChosen, setsChosen, groupsChosen);

  const participants = jornada.participants || [];
  const waitlist = jornada.waitlist || [];
  const isParticipant = player && participants.some((p) => p.playerId === player.id);
  const isWaitlisted = player && waitlist.some((p) => p.playerId === player.id);
  const venue = VENUES[jornada.venueKey] || VENUES.joves;
  const schedule = jornada.schedule || scheduleForDate(jornada.date);

  const playerById = (id) => players.find((p) => p.id === id);

  const join = async () => {
    if (!player) return;
    setBusy(true);
    const jref = doc(db, "jornadas", jornada.id);
    if (participants.length >= MAX_PARTICIPANTS) {
      if (waitlist.length >= MAX_WAITLIST) {
        alert(t("jornada_full"));
        setBusy(false);
        return;
      }
      await updateDoc(jref, {
        waitlist: arrayUnion({ playerId: player.id, joinedAt: Date.now() }),
      });
      alert(t("added_to_waitlist", { pos: waitlist.length + 1 }));
    } else {
      await updateDoc(jref, {
        participants: arrayUnion({ playerId: player.id, confirmed: true, paid: false, joinedAt: Date.now() }),
      });
    }
    setBusy(false);
  };

  const leave = async () => {
    if (!player) return;
    setBusy(true);
    const jref = doc(db, "jornadas", jornada.id);
    const entry = participants.find((p) => p.playerId === player.id);
    if (entry) await updateDoc(jref, { participants: arrayRemove(entry) });
    const wentry = waitlist.find((p) => p.playerId === player.id);
    if (wentry) await updateDoc(jref, { waitlist: arrayRemove(wentry) });
    // promote first waitlisted player if a confirmed spot opened
    if (entry && waitlist.length) {
      const promoted = waitlist[0];
      await updateDoc(jref, {
        waitlist: arrayRemove(promoted),
        participants: arrayUnion({ ...promoted, confirmed: true, paid: false, promoted: true }),
      });
    }
    setBusy(false);
  };

  const markPaid = async (playerId) => {
    const jref = doc(db, "jornadas", jornada.id);
    const entry = participants.find((p) => p.playerId === playerId);
    if (!entry) return;
    await updateDoc(jref, { participants: arrayRemove(entry) });
    await updateDoc(jref, { participants: arrayUnion({ ...entry, paid: true }) });
  };

  const addSelected = async () => {
    const ids = Object.keys(pickSel).filter((id) => pickSel[id]);
    const room = MAX_PARTICIPANTS - participants.length;
    if (!ids.length) return;
    if (ids.length > room) {
      alert(`Només hi caben ${room} jugadors més (màxim ${MAX_PARTICIPANTS}).`);
      return;
    }
    setBusy(true);
    try {
      const now = Date.now();
      await updateDoc(doc(db, "jornadas", jornada.id), {
        participants: arrayUnion(...ids.map((id, i) => ({ playerId: id, confirmed: true, paid: false, joinedAt: now + i, addedByAdmin: true }))),
      });
      setPickSel({});
      setPickOpen(false);
    } catch (e) {
      alert("No s'han pogut afegir: " + (e?.message || e));
    }
    setBusy(false);
  };

  const addTopRanking = async () => {
    const have = new Set(participants.map((p) => p.playerId));
    const ids = finalQualifiedIds.filter((id) => !have.has(id));
    if (!ids.length) { alert(t("final_add_top_none")); return; }
    if (!window.confirm(t("final_add_top_confirm", { n: ids.length, total: FINAL_SPOTS }))) return;
    setBusy(true);
    try {
      const now = Date.now();
      await updateDoc(doc(db, "jornadas", jornada.id), {
        participants: arrayUnion(...ids.map((id, i) => ({ playerId: id, confirmed: true, paid: false, joinedAt: now + i, addedByAdmin: true }))),
      });
    } catch (e) {
      alert("No s'han pogut afegir: " + (e?.message || e));
    }
    setBusy(false);
  };

  const removeParticipant = async (playerId) => {
    const p = playerById(playerId);
    if (!window.confirm(t("confirm_remove_participant", { name: p?.name || "" }))) return;
    const jref = doc(db, "jornadas", jornada.id);
    const entry = participants.find((x) => x.playerId === playerId);
    if (entry) await updateDoc(jref, { participants: arrayRemove(entry) });
  };

  const startTournament = async (format) => {
    const bo = bestOfSel ?? (plan.options.find((o) => o.format === format)?.bestOf || bestOfChosen);
    if (!window.confirm(`Format: ${format === "suis" ? "Sistema suís" : format === "nivellats" ? "Grups nivellats" : `${groupsChosen} grup(s) + Quadre Or/Plata`}\nPartits al millor de ${bo} sets · ${tablesChosen} taules\n\nConfirmes? (després no es pot tornar enrere)`)) return;
    setBusy(true);
    const jref = doc(db, "jornadas", jornada.id);
    const ids = [...new Set(participants.map((p) => p.playerId))];
    const ratings = {};
    ids.forEach((id) => (ratings[id] = seedAdj[id] ?? (playerById(id)?.elo || ELO_START)));
    const famOf = {};
    ids.forEach((id) => { const e = (playerById(id)?.familyEmail || "").trim().toLowerCase(); if (e) famOf[id] = e; });

    if (format === "grups" || format === "nivellats") {
      const groups = makeGroups(ids, ratings, groupsChosen, famOf);
      const groupsData = groups.map((g, i) => ({
        id: `g${i}`,
        players: g,
        matches: roundRobin(g),
      }));
      scheduleGroups(groupsData, tablesChosen);
      await adminWrite(admin, [opUpd(`jornadas/${jornada.id}`, {
        format,
        tables: tablesChosen,
        bestOf: bo,
        status: format === "nivellats" ? "grups_r1" : "grups",
        groups: groupsData,
      })]);
    } else if (format === "suis") {
      const round1 = generateSwissRound(ids, ratings, []);
      await adminWrite(admin, [opUpd(`jornadas/${jornada.id}`, {
        format: "suis",
        tables: tablesChosen,
        bestOf: bo,
        status: "suis",
        swissRounds: [{ round: 1, matches: round1 }],
      })]);
    }
    setBusy(false);
  };

  // s1 == null clears the result (admin correction).
  const saveMatchResult = async (field, groupId, matchId, s1, s2, sets) => {
    const jref = doc(db, "jornadas", jornada.id);
    const patch = (m) => (m.id === matchId
      ? (s1 == null ? { ...m, s1: null, s2: null, sets: [], done: false, doneAt: null } : { ...m, s1, s2, sets: sets || [], done: true, doneAt: Date.now() })
      : m);
    // transaction: re-read the latest data right before writing so simultaneous results
    // coming from several phones never overwrite each other
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(jref);
      const list = [...((snap.data() || {})[field] || [])];
      const gIdx = groupId == null
        ? list.findIndex((g) => (g.matches || []).some((m) => m.id === matchId))
        : list.findIndex((g) => g.id === groupId);
      if (gIdx === -1) return;
      list[gIdx] = { ...list[gIdx], matches: list[gIdx].matches.map(patch) };
      tx.update(jref, { [field]: list });
    });
  };

  // Master only, before any match is played: remove groups/brackets and go back to sign-ups.
  const undoTournament = async () => {
    const played = [...(jornada.groups || []), ...(jornada.groupsR2 || [])].some((g) => (g.matches || []).some((m) => m.done))
      || (jornada.swissRounds || []).some((r) => (r.matches || []).some((m) => m.done));
    if (played) { alert("Ja hi ha partits jugats: no es pot desfer el torneig."); return; }
    if (!window.confirm("Desfer el torneig? S'esborren els grups i els quadres i la jornada torna a inscripcions. Els inscrits i els pagaments es mantenen.")) return;
    try {
      await adminWrite(admin, [opUpd(`jornadas/${jornada.id}`, {
        status: "inscripcio", format: null, groups: [], groupsR2: [], swissRounds: [], bracketGold: null, bracketSilver: null,
      })]);
    } catch (e) { alert(e?.message || e); }
  };

  const rescheduleGroups = async () => {
    const field = jornada.status === "grups_r2" ? "groupsR2" : "groups";
    const groups = JSON.parse(JSON.stringify(jornada[field] || []));
    // only the matches still to play are re-planned; played ones keep their result
    scheduleGroups(groups.map((g) => ({ ...g, matches: g.matches.filter((m) => !m.done) })), jornadaTables);
    await updateDoc(doc(db, "jornadas", jornada.id), { [field]: groups });
  };

  const generateRound2Nivellats = async () => {
    const groups = jornada.groups || [];
    const standingsByGroup = groups.map((g) => groupStandings(g));
    const levelGroups = buildLevelGroups(standingsByGroup);
    const groupsR2 = levelGroups.map((g, i) => ({
      id: `g2_${i}`,
      players: g,
      matches: roundRobin(g),
    }));
    scheduleGroups(groupsR2, jornadaTables);
    try {
      await adminWrite(admin, [opUpd(`jornadas/${jornada.id}`, { status: "grups_r2", groupsR2 })]);
    } catch (e) { alert(e?.message || e); }
  };

  const generateBrackets = async () => {
    const groups = jornada.groups || [];
    const allComplete = groups.every((g) => groupComplete(g));
    if (!allComplete) {
      alert(t("alert_groups_incomplete"));
      return;
    }
    const standingsByGroup = groups.map((g) => groupStandings(g));
    // The better half of every group goes to Gold (2 of 4, 3 of 5-6, 4 of 7),
    // seeded by finishing position so group winners are kept apart.
    const gold = [];
    const silver = [];
    const maxLen = Math.max(0, ...standingsByGroup.map((s) => s.length));
    for (let r = 0; r < maxLen; r++) {
      standingsByGroup.forEach((s) => {
        if (r >= s.length) return;
        (r < Math.ceil(s.length / 2) ? gold : silver).push(s[r].playerId);
      });
    }
    const bal = balanceBrackets(gold, silver);
    try {
      await adminWrite(admin, [opUpd(`jornadas/${jornada.id}`, {
        status: "eliminatories",
        bracketGold: buildBracket(bal.gold),
        bracketSilver: buildBracket(bal.silver) || null,
      })]);
    } catch (e) { alert(e?.message || e); }
  };

  const closeJornada = async () => {
    if (!window.confirm(t("confirm_close_jornada"))) return;
    if (jornada.status === "tancada") return;
    setBusy(true);
    try {
      const podium = computePodium(jornada) || null;
      const ops = [];
      let mvp = null, mvpGain = 0;
      if (!jornada.isTest) {
        const res = applyJornadaResults(jornada, players);
        mvp = res.mvp; mvpGain = res.mvpGain;
        Object.entries(res.updates).forEach(([id, fields]) => ops.push(opUpd(`players/${id}`, fields)));
      }
      const jUpdate = { status: "tancada" };
      if (!jornada.isTest) jUpdate.podium = { ...(podium || {}), ...(mvp ? { mvp, mvpGain } : {}) };
      ops.push(opUpd(`jornadas/${jornada.id}`, jUpdate, { ts: ["closedAt"] }));
      // guard: if another device closed the jornada first, nothing is applied twice
      await adminWrite(admin, ops, { path: `jornadas/${jornada.id}`, field: "status", notEqual: "tancada" });
    } catch (e) {
      alert("No s'ha pogut tancar la jornada: " + (e?.message || e));
    }
    setBusy(false);
  };

  // Master only: rebuild the ELO of a closed jornada with the current rules. Every player whose whole
  // history is this jornada is reset to his state before it and the jornada is replayed.
  const recalcClosedJornada = async () => {
    if (jornada.status !== "tancada" || jornada.isTest) return;
    const inJ = new Set();
    [...(jornada.groups || []), ...(jornada.groupsR2 || [])].forEach((g) => (g.matches || []).forEach((m) => { [m.p1, m.p2, m.refereeId].forEach((x) => x && inJ.add(x)); }));
    (jornada.swissRounds || []).forEach((r) => (r.matches || []).forEach((m) => { [m.p1, m.p2, m.refereeId].forEach((x) => x && inJ.add(x)); }));
    ["bracketGold", "bracketSilver"].forEach((k) => (jornada[k]?.rounds || []).forEach((r) => r.matches.forEach((m) => { [m.p1, m.p2].forEach((x) => x && inJ.add(x)); })));
    const skipped = [];
    const base = players.map((p) => {
      if (!inJ.has(p.id)) return p;
      const hist = p.matchHistory || [];
      if (hist.some((h) => h.jornadaId !== jornada.id)) { skipped.push(p.name); return p; }
      const start = hist.length ? hist[0].eloBefore ?? ELO_START : (p.elo ?? ELO_START);
      return { ...p, elo: start, peakElo: start, played: 0, wins: 0, losses: 0, matchHistory: [], opponents: [], earnedBadges: [], refereed: 0, podiums: 0, goldTitles: 0, silverTitles: 0, groupFirsts: 0, founder: false };
    });
    const res = applyJornadaResults(jornada, base);
    const lines = Object.entries(res.updates)
      .filter(([id]) => !skipped.includes(players.find((p) => p.id === id)?.name))
      .map(([id, f]) => { const p = players.find((x) => x.id === id); return `${p?.name}: ${Math.round(p?.elo ?? ELO_START)} → ${Math.round(f.elo)}`; });
    const msg = `Recalcular l'ELO de «${jornada.name}» amb les regles noves?\n\n${lines.join("\n")}${skipped.length ? `\n\nNo es toquen (tenen historial d'altres jornades): ${skipped.join(", ")}` : ""}`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    try {
      const ops = [];
      Object.entries(res.updates).forEach(([id, fields]) => {
        const p = players.find((x) => x.id === id);
        if (p && skipped.includes(p.name)) return;
        ops.push(opUpd(`players/${id}`, fields));
      });
      ops.push(opUpd(`jornadas/${jornada.id}`, { podium: { ...(computePodium(jornada) || {}), ...(res.mvp ? { mvp: res.mvp, mvpGain: res.mvpGain } : {}) } }));
      await adminWrite(admin, ops);
      alert("ELO recalculat.");
    } catch (e) {
      alert("No s'ha pogut recalcular: " + (e?.message || e));
    }
    setBusy(false);
  };

  const finalQualifiedIds = jornada.isFinal
    ? players
        .filter((p) => p.active !== false)
        .sort((a, b) => (b.elo || ELO_START) - (a.elo || ELO_START))
        .slice(0, FINAL_SPOTS)
        .map((p) => p.id)
    : [];
  const finalQualified = !jornada.isFinal || (player && finalQualifiedIds.includes(player.id));

  const deleteJornada = async () => {
    if (!window.confirm(t("confirm_delete_jornada", { name: jornada.name }))) return;
    if (jornada.status === "tancada" && !jornada.isTest && !window.confirm(
      `«${jornada.name}» és una jornada OFICIAL ja tancada. Esborrar-la NO desfà els punts d'ELO ni les insígnies que ja s'han donat als jugadors; només treu la jornada i els seus resultats de la llista.\n\nSegur que vols esborrar-la? No es pot desfer.`
    )) return;
    try {
      await adminWrite(admin, [opDel(`jornadas/${jornada.id}`)]);
      onBack();
    } catch {
      alert(t("delete_jornada_error"));
    }
  };

  return (
    <div className="jornada-detail">
      <button className="back-btn" onClick={onBack}>{t("back")}</button>
      <h2>{jornada.name}{jornada.isTest ? t("tag_test") : ""}{jornada.isFinal ? t("tag_final") : ""}</h2>
      <p className="jornada-meta">
        {jornada.date} · {venue.name} ·{" "}
        {schedule.end
          ? hoursText(schedule, t)
          : `${t("schedule_opening")}: ${schedule.opening} · ${t("schedule_start")}: ${schedule.start}`}
        {jornada.responsible ? ` · ${t("jr_responsible", { name: jornada.responsible })}` : ""}
      </p>
      {admin?.type === "master" && jornada.status !== "tancada" && <JornadaEditor admin={admin} jornada={jornada} />}
      <p className="jornada-status-label">{t(`status_${jornada.status}`) || jornada.status}</p>
      {jornada.bestOf && jornada.status !== "inscripcio" && (
        <p className="hint small">
          Partits al millor de {jornada.bestOf} sets
          {(admin?.type === "master" || admin?.type === "venue") && jornada.status !== "tancada" && (
            <>
              {" · "}
              <button className="secondary small" onClick={() => updateDoc(doc(db, "jornadas", jornada.id), { bestOf: jornada.bestOf === 5 ? 3 : 5 })}>
                Canviar a {jornada.bestOf === 5 ? 3 : 5} sets
              </button>
            </>
          )}
        </p>
      )}

      {jornada.status === "inscripcio" && (
        <div className="registration-box">
          <p>{participants.length} / {jornada.isFinal ? FINAL_SPOTS : MAX_PARTICIPANTS} {t("players_count_suffix")}</p>
          {jornada.isFinal && <p className="hint">{t("final_by_ranking", { n: FINAL_SPOTS })}</p>}
          {player && !jornada.isFinal && (
            isParticipant ? (
              <button disabled={busy} className="danger" onClick={leave}>{t("leave_btn")}</button>
            ) : isWaitlisted ? (
              <p className="hint">{t("you_are_waitlisted")}</p>
            ) : participants.length >= MAX_PARTICIPANTS ? (
              <button disabled={busy} onClick={join}>{t("join_waitlist_btn")}</button>
            ) : (
              <button disabled={busy} onClick={join}>
                {jornada.isTest ? t("join_btn_free") : t("join_btn")}
              </button>
            )
          )}

          {(admin?.type === "master" || admin?.type === "venue") && jornada.isFinal && (
            <div className="admin-pick">
              <button className="secondary" disabled={busy} onClick={addTopRanking}>{t("final_add_top_btn", { n: FINAL_SPOTS })}</button>
            </div>
          )}
          {(admin?.type === "master" || admin?.type === "venue") && (
            <div className="admin-pick">
              <button className="secondary" onClick={() => setPickOpen((v) => !v)}>
                {pickOpen ? "Tancar selecció" : "➕ Apuntar jugadors (triar-los jo)"}
              </button>
              {pickOpen && (() => {
                const inIds = new Set([...participants, ...waitlist].map((x) => x.playerId));
                const q = pickQ.trim().toLowerCase();
                const list = players
                  .filter((p) => p.active !== false && !inIds.has(p.id))
                  .filter((p) => !q || (p.name || "").toLowerCase().includes(q))
                  .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
                const n = Object.values(pickSel).filter(Boolean).length;
                return (
                  <div className="pick-box">
                    <input value={pickQ} onChange={(e) => setPickQ(e.target.value)} placeholder="Cerca per nom…" />
                    <ul className="pick-list">
                      {list.map((p) => (
                        <li key={p.id}>
                          <label className="checkbox-line">
                            <input
                              type="checkbox"
                              checked={!!pickSel[p.id]}
                              onChange={(e) => setPickSel((s) => ({ ...s, [p.id]: e.target.checked }))}
                            />
                            {p.name}
                          </label>
                        </li>
                      ))}
                      {list.length === 0 && <li className="hint">Cap jugador disponible.</li>}
                    </ul>
                    <button disabled={busy || n === 0} onClick={addSelected}>Afegir {n} seleccionat{n === 1 ? "" : "s"}</button>
                  </div>
                );
              })()}
            </div>
          )}

          <ul className="participant-list">
            {participants.map((entry) => {
              const p = playerById(entry.playerId);
              return (
                <li key={entry.playerId}>
                  {p?.name || "?"}
                  {entry.paid && <span className="tag paid">{t("paid")}</span>}
                  {admin?.type === "venue" || admin?.type === "master" ? (
                    <>
                      {!entry.paid && (
                        <button onClick={() => markPaid(entry.playerId)}>{t("mark_paid")}</button>
                      )}
                      <button className="danger small" onClick={() => removeParticipant(entry.playerId)}>
                        {t("remove_participant")}
                      </button>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {waitlist.length > 0 && (
            <div className="waitlist-box">
              <h4>{t("waitlist_title")}</h4>
              <ul>
                {waitlist.map((entry) => (
                  <li key={entry.playerId}>{playerById(entry.playerId)?.name || "?"}</li>
                ))}
              </ul>
            </div>
          )}

          {(admin?.type === "master" || admin?.type === "venue") && participants.length >= 3 && (
            <div className="start-tournament-box">
              <h4>{t("start_tournament_title")}</h4>
              <div className="start-reco">
                <div className="start-reco-top">
                  <span className="start-reco-label">{formatChosen === plan.recommended ? "⭐ Recomanat" : "Triat per tu"} · {participants.length} jugadors</span>
                  <b className="start-reco-name">{PLAN_NAMES[formatChosen]}</b>
                </div>
                <ul className="start-reco-facts">
                  {formatChosen === "suis" && <li>🔁 {chosenRounds} rondes</li>}
                  {formatChosen !== "suis" && <li>👥 {groupsChosen} grup{groupsChosen > 1 ? "s" : ""}{formatChosen === "grups" ? " + Quadre Or/Plata" : ""}</li>}
                  <li>🏓 Partits al millor de {setsChosen} sets</li>
                  <li>🪑 {tablesChosen} taules</li>
                  <li>⏱️ ~{Math.floor(chosenMinutes / 60)} h {chosenMinutes % 60} min de {Math.floor(plan.minutes / 60)} h {plan.minutes % 60 ? `${plan.minutes % 60} min` : ""} {chosenMinutes <= plan.minutes - 10 ? "✅" : "⚠️ no hi cap"}</li>
                </ul>
                {!chosenOpt.viable && <p className="hint">El suís necessita {Math.floor(participants.length / 2)} taules com a mínim. Puja les taules o tria un altre format.</p>}
                <button className="start-go" disabled={busy || !chosenOpt.viable} onClick={() => startTournament(formatChosen)}>▶ Començar la jornada</button>
              </div>
              <details className="start-change">
                <summary>Canviar format, sets o taules</summary>
                <div className="start-change-body">
                  {plan.options.map((o) => (
                    <label key={o.format} className={`start-opt ${o.format === formatChosen ? "on" : ""}`}>
                      <input type="radio" name="fmt" checked={o.format === formatChosen} onChange={() => setFormatSel(o.format)} />
                      <span>
                        <b>{PLAN_NAMES[o.format]}</b>{o.format === plan.recommended ? " ⭐" : ""}
                        <small>~{Math.floor(o.minutes / 60)} h {o.minutes % 60} min{o.format === "suis" ? ` · ${o.rounds} rondes` : ""} · {!o.viable ? `calen ${Math.floor(participants.length / 2)} taules` : o.fits ? "hi cap" : "no hi cap en l'horari"}</small>
                      </span>
                    </label>
                  ))}
                  <label className="tourney-opt">
                    Partits al millor de
                    <select value={setsChosen} onChange={(e) => setBestOfSel(Number(e.target.value))}>
                      <option value={3}>3 sets (més ràpid)</option>
                      <option value={5}>5 sets</option>
                    </select>
                  </label>
                  <label className="tourney-opt">
                    Taules que muntes
                    <select value={tablesChosen} onChange={(e) => setTablesSel(Number(e.target.value))}>
                      {Array.from({ length: MAX_TABLES - MIN_TABLES + 1 }, (_, i) => MIN_TABLES + i).map((tb) => (
                        <option key={tb} value={tb}>{tb}{tb === plan.tablesRec ? " (recomanat)" : ""}</option>
                      ))}
                    </select>
                  </label>
                  {formatChosen !== "suis" && (
                    <label className="tourney-opt">
                      Nombre de grups
                      <select value={groupsChosen} onChange={(e) => setGroupsSel(Number(e.target.value))}>
                        {Array.from({ length: Math.max(1, Math.min(10, Math.floor(participants.length / 2))) }, (_, i) => i + 1).map((g) => (
                          <option key={g} value={g}>{g}{g === rec.numGroups ? " (recomanat)" : ""}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <details className="seed-adjust">
                    <summary>Ajustar nivell per al sorteig (opcional)</summary>
                    <p className="hint small">Surt l'ELO actual. Canvia'l només per a qui estigui mal situat al rànquing (només afecta el sorteig, no l'ELO). Els del mateix email no aniran al mateix grup.</p>
                    {participants
                      .map((p) => ({ id: p.playerId, name: playerById(p.playerId)?.name || "?", elo: Math.round(seedAdj[p.playerId] ?? (playerById(p.playerId)?.elo || ELO_START)) }))
                      .sort((x, y) => y.elo - x.elo)
                      .map((r) => (
                        <label key={r.id} className="tourney-opt">
                          {r.name}
                          <input type="number" style={{ width: 80 }} value={r.elo} onChange={(e) => setSeedAdj({ ...seedAdj, [r.id]: Number(e.target.value) })} />
                        </label>
                      ))}
                  </details>
                  <p className="hint small">Temps estimat aproximat. Amb més taules del recomanat gairebé no s'estalvia temps.</p>
                </div>
              </details>
            </div>
          )}
        </div>
      )}

      {phases.length > 1 && (
        <div className="phase-tabs">
          {phases.map((ph) => (
            <button key={ph} className={view === ph ? "active" : ""} onClick={() => setPhaseSel(ph)}>{PH[ph]}</button>
          ))}
        </div>
      )}

      {live && player && !["inscripcio", "tancada"].includes(jornada.status) && <MyNextMatch jornada={jornada} players={players} player={player} />}

      {live && (jornada.status === "grups" || jornada.status === "grups_r1" || jornada.status === "grups_r2") && (admin?.type === "master" || admin?.type === "venue") && (
        <p className="hint small">
          <button className="secondary small" onClick={() => window.confirm(t("ad_reschedule_confirm")) && rescheduleGroups()}>
            🔄 {t("ad_reschedule_btn", { tables: jornadaTables })}
          </button>
          {admin?.type === "master" && (
            <button className="secondary small" style={{ marginLeft: 8 }} onClick={undoTournament}>↩️ {t("ad_undo_tournament")}</button>
          )}
        </p>
      )}
      {(view === "grups" || view === "grups2") && live && (
        <GroupsView
          jornada={jornada}
          field={jornada.status === "grups_r2" ? "groupsR2" : "groups"}
          players={players}
          admin={admin}
          player={player}
          bestOf={jornada.bestOf || 5}
          onSaveResult={saveMatchResult}
          onNextStep={
            jornada.status === "grups_r1"
              ? generateRound2Nivellats
              : jornada.status === "grups"
              ? generateBrackets
              : null
          }
          nextStepLabel={jornada.status === "grups_r1" ? t("generate_round2") : t("generate_brackets")}
          onCloseNoBrackets={jornada.status === "grups_r2" ? closeJornada : null}
        />
      )}
      {(view === "grups" || view === "grups2") && !live && (
        <GroupsView jornada={jornada} field={view === "grups2" ? "groupsR2" : "groups"} players={players} admin={null} player={null} bestOf={jornada.bestOf || 5} onSaveResult={() => {}} onNextStep={null} nextStepLabel="" onCloseNoBrackets={null} />
      )}

      {view === "suis" && (
        live
          ? <SwissView jornada={jornada} players={players} admin={admin} player={player} bestOf={jornada.bestOf || 5} onSaveResult={saveMatchResult} onClose={closeJornada} />
          : <SwissView jornada={jornada} players={players} admin={null} player={null} bestOf={jornada.bestOf || 5} onSaveResult={() => {}} onClose={null} />
      )}

      {view === "quadres" && (
        live
          ? <BracketsView jornada={jornada} players={players} admin={admin} player={player} bestOf={jornada.bestOf || 5} onSaveResult={saveMatchResult} onClose={closeJornada} />
          : <BracketsView jornada={jornada} players={players} admin={null} player={null} bestOf={jornada.bestOf || 5} onSaveResult={() => {}} onClose={null} />
      )}

      {jornada.status === "tancada" && !jornada.isTest && admin?.type === "master" && (
        <p className="hint small">
          <button className="secondary small" disabled={busy} onClick={recalcClosedJornada}>♻️ {t("ad_recalc_btn")}</button>
        </p>
      )}
      {view === "final" && jornada.status === "tancada" && (jornada.podium || computePodium(jornada)) && (
        <PodiumView jornada={jornada} players={players} />
      )}

      {admin?.type === "master" && (
        <button className="danger delete-jornada" onClick={deleteJornada}>{t("delete_jornada_btn")}</button>
      )}
    </div>
  );
}


// «El teu proper partit»: mesa, torn i rival, per al jugador (i la seva família) amb la jornada en marxa.
function MyNextMatch({ jornada, players, player }) {
  const { t } = useLang();
  const fam = (player.familyEmail || "").trim().toLowerCase();
  const ids = [player.id, ...(fam ? players.filter((p) => (p.familyEmail || "").trim().toLowerCase() === fam).map((p) => p.id) : [])];
  const nf = nextFor(jornada, ids);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  const where = (x) => (x.kind === "group" ? `${t("mn_turn")} ${x.turn} · ${t("mn_table")} ${x.table}` : x.kind === "swiss" ? `${t("mn_round")} ${x.round} · ${t("mn_table")} ${x.table}` : `${x.group} · ${t("mn_round")} ${x.round}`);
  if (!nf.play && !nf.ref) return <div className="mynext none"><p>{t("mn_none")}</p></div>;
  const me = nf.play ? (ids.includes(nf.play.m.p1) ? nf.play.m.p1 : nf.play.m.p2) : null;
  const opp = nf.play ? (me === nf.play.m.p1 ? nf.play.m.p2 : nf.play.m.p1) : null;
  const now = nf.play && nf.nowTurn != null && nf.play.turn === nf.nowTurn;
  return (
    <div className={"mynext" + (now ? " now" : "")}>
      {nf.play && (
        <>
          <h4>🏓 {t("mn_title")}{ids.length > 1 ? ` · ${nameOf(me)}` : ""}</h4>
          <p className="mn-big">{where(nf.play)}</p>
          <p>{t("mn_vs", { name: nameOf(opp) })}</p>
          <p className="mn-state">{now ? `👉 ${t("mn_now")}` : nf.remainingBefore > 0 ? t("mn_turns_left", { n: nf.remainingBefore }) : ""}</p>
        </>
      )}
      {nf.ref && (!nf.play || nf.ref.turn <= nf.play.turn) && (
        <p className="mn-ref">⚖️ {t("mn_ref", { where: where(nf.ref), a: nameOf(nf.ref.m.p1), b: nameOf(nf.ref.m.p2) })}</p>
      )}
    </div>
  );
}

// El jugador que ha metido un resultado puede corregirlo durante 10 minutos (si se equivocó con el móvil).
const SELF_FIX_MS = 10 * 60 * 1000;
const recentlyEntered = (m) => !!m.done && !!m.doneAt && Date.now() - m.doneAt < SELF_FIX_MS;

function GroupsView({ jornada, field, players, admin, player, bestOf, onSaveResult, onNextStep, nextStepLabel, onCloseNoBrackets }) {
  const { t } = useLang();
  const groups = jornada[field] || [];
  const playerById = (id) => players.find((p) => p.id === id);
  const staff = admin?.type === "master" || admin?.type === "venue" || admin?.type === "referee";
  // own matches, plus those of anyone who shares the family email (a parent can enter the children's results)
  const mine = (m) => {
    if (!player) return false;
    if (m.p1 === player.id || m.p2 === player.id) return true;
    const fam = (player.familyEmail || "").trim().toLowerCase();
    if (!fam) return false;
    return [m.p1, m.p2].some((id) => ((playerById(id)?.familyEmail) || "").trim().toLowerCase() === fam);
  };
  const allComplete = groups.every((g) => groupComplete(g));
  const turnsTotal = Math.max(0, ...groups.flatMap((g) => g.matches.map((m) => m.turn || 0)));

  return (
    <div className="groups-view">
      {turnsTotal > 0 && <p className="hint small">{t("gv_hint", { tables: jornada.tables || TABLES_AVAILABLE, turns: turnsTotal })}</p>}
      {groups.map((g, gi) => {
        const standings = groupStandings(g);
        return (
          <div key={g.id} className="group-card">
            <h4>{field === "groupsR2" ? `${t("gv_level")} ${gi + 1}` : `${t("gv_group")} ${String.fromCharCode(65 + gi)}`}</h4>
            <table className="standings-table">
              <tbody>
                {standings.map((row, i) => (
                  <tr key={row.playerId}>
                    <td>{i + 1}</td>
                    <td>{playerById(row.playerId)?.name}</td>
                    <td>{row.wins}-{row.losses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="match-list">
              {[...g.matches].sort((x, y) => (x.turn || 0) - (y.turn || 0) || (x.table || 0) - (y.table || 0)).map((m) => (
                <MatchRow
                  key={m.id}
                  match={m}
                  p1={playerById(m.p1)}
                  p2={playerById(m.p2)}
                  referee={m.refereeId ? playerById(m.refereeId) : null}
                  canEdit={staff || mine(m) || (!!player && m.refereeId === player.id)}
                  canFix={staff || (mine(m) && recentlyEntered(m))}
                  mine={mine(m)}
                  turn={m.turn}
                  table={m.table}
                  bestOf={bestOf}
                  confirmEntry={!staff}
                  onSave={(s1, s2, sets) => onSaveResult(field, g.id, m.id, s1, s2, sets)}
                  onReset={() => onSaveResult(field, g.id, m.id, null, null)}
                />
              ))}
            </ul>
          </div>
        );
      })}
      {staff && allComplete && onNextStep && (
        <button onClick={onNextStep}>{nextStepLabel}</button>
      )}
      {staff && allComplete && onCloseNoBrackets && (
        <button onClick={onCloseNoBrackets}>{t("close_no_brackets")}</button>
      )}
    </div>
  );
}

function SwissView({ jornada, players, admin, player, bestOf, onSaveResult, onClose }) {
  const { t } = useLang();
  const rounds = jornada.swissRounds || [];
  const playerById = (id) => players.find((p) => p.id === id);
  const staff = admin?.type === "master" || admin?.type === "venue" || admin?.type === "referee";
  // own matches, plus those of anyone who shares the family email (a parent can enter the children's results)
  const mine = (m) => {
    if (!player) return false;
    if (m.p1 === player.id || m.p2 === player.id) return true;
    const fam = (player.familyEmail || "").trim().toLowerCase();
    if (!fam) return false;
    return [m.p1, m.p2].some((id) => ((playerById(id)?.familyEmail) || "").trim().toLowerCase() === fam);
  };
  const last = rounds[rounds.length - 1];
  const lastComplete = last ? last.matches.every((m) => m.done || m.bye) : false;

  const nextRound = async () => {
    const ratings = {};
    players.forEach((p) => (ratings[p.id] = p.elo || ELO_START));
    // pairing score: wins in this jornada first, ELO as tie-break
    const winsIn = {};
    rounds.forEach((r) => r.matches.forEach((m) => {
      if (m.bye && m.p1) winsIn[m.p1] = (winsIn[m.p1] || 0) + 1;
      else if (m.done && m.s1 != null && m.s2 != null && m.s1 !== m.s2) {
        const w = m.s1 > m.s2 ? m.p1 : m.p2;
        winsIn[w] = (winsIn[w] || 0) + 1;
      }
    }));
    Object.keys(ratings).forEach((id) => { ratings[id] = (winsIn[id] || 0) * 100000 + ratings[id]; });
    const ids = jornada.participants.map((p) => p.playerId);
    const played = rounds.flatMap((r) => r.matches.map((m) => [m.p1, m.p2].sort().join("-")));
    const matches = generateSwissRound(ids, ratings, played);
    const jref = doc(db, "jornadas", jornada.id);
    await updateDoc(jref, {
      swissRounds: [...rounds, { round: rounds.length + 1, matches }],
    });
  };

  const undoLastRound = async () => {
    if (!window.confirm("Esborrar l'última ronda? Es podrà tornar a generar.")) return;
    await updateDoc(doc(db, "jornadas", jornada.id), { swissRounds: rounds.slice(0, -1) });
  };

  return (
    <div className="swiss-view">
      <SwissTable jornada={jornada} players={players} />
      {rounds.map((r) => (
        <div key={r.round} className="round-card">
          <h4>{t("round_label", { n: r.round })}</h4>
          <ul className="match-list">
            {r.matches.filter((m) => !m.bye).map((m, mi) => ({ ...m, __t: mi + 1 })).concat(r.matches.filter((m) => m.bye)).map((m) => (
              <MatchRow
                key={m.id}
                match={m}
                p1={playerById(m.p1)}
                p2={playerById(m.p2)}
                canEdit={staff || mine(m)}
                canFix={staff || (mine(m) && recentlyEntered(m))}
                table={m.__t}
                mine={mine(m)}
                bestOf={bestOf}
                confirmEntry={!staff}
                onSave={(s1, s2, sets) => onSaveResult("swissRounds", null, m.id, s1, s2, sets)}
                onReset={() => onSaveResult("swissRounds", null, m.id, null, null)}
              />
            ))}
          </ul>
        </div>
      ))}
      {staff && lastComplete && (
        <>
          <button onClick={nextRound}>{t("next_round")}</button>
          <button onClick={onClose}>{t("close_jornada")}</button>
        </>
      )}
      {staff && rounds.length > 1 && last && !last.matches.some((m) => m.done && !m.bye) && (
        <p className="hint small">
          <button className="secondary small" onClick={undoLastRound}>↩︎ {t("ad_undo_round_btn")}</button>
        </p>
      )}
    </div>
  );
}

function SwissTable({ jornada, players }) {
  const { lang } = useLang();
  const L = {
    ca: { h: "Classificació", p: "Jugador", s: "Sets", n: "Empat a victòries: primer l'enfrontament directe, després diferència de sets i de punts. 💤 = ha descansat una ronda (compta com a victòria)." },
    es: { h: "Clasificación", p: "Jugador", s: "Sets", n: "Empate a victorias: primero el cara a cara, luego diferencia de sets y de puntos. 💤 = ha descansado una ronda (cuenta como victoria)." },
    en: { h: "Standings", p: "Player", s: "Sets", n: "Ties on wins: head-to-head first, then set and point difference. 💤 = had a bye (counts as a win)." },
  }[lang] || {};
  const rows = swissStandings(jornada);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  if (!rows.length) return null;
  return (
    <div className="group-card swiss-table">
      <h4>{L.h}</h4>
      <table className="standings-table">
        <thead>
          <tr><th>#</th><th>{L.p}</th><th>V-D</th><th>{L.s}</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.playerId}>
              <td>{i + 1}</td>
              <td>{nameOf(r.playerId)}{r.byes ? <small> 💤</small> : null}</td>
              <td>{r.wins}-{r.losses}</td>
              <td>{r.setsWon}-{r.setsLost}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint small">{L.n}</p>
    </div>
  );
}

function BracketsView({ jornada, players, admin, player, bestOf, onSaveResult, onClose }) {
  const { t } = useLang();
  const playerById = (id) => players.find((p) => p.id === id);
  const staff = admin?.type === "master" || admin?.type === "venue" || admin?.type === "referee";
  // own matches, plus those of anyone who shares the family email (a parent can enter the children's results)
  const mine = (m) => {
    if (!player) return false;
    if (m.p1 === player.id || m.p2 === player.id) return true;
    const fam = (player.familyEmail || "").trim().toLowerCase();
    if (!fam) return false;
    return [m.p1, m.p2].some((id) => ((playerById(id)?.familyEmail) || "").trim().toLowerCase() === fam);
  };

  const saveBracketMatch = async (bracketKey, matchId, s1, s2, sets) => {
    try {
      const jref = doc(db, "jornadas", jornada.id);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(jref);
        const bracket = propagateBracket((snap.data() || {})[bracketKey], matchId, s1, s2, sets);
        tx.update(jref, { [bracketKey]: bracket });
      });
    } catch (e) {
      alert(e?.message === "downstream_done"
        ? t("br_downstream")
        : t("br_save_error"));
    }
  };

  const renderBracket = (bracket, key, title) => {
    if (!bracket) return null;
    const rounds = bracket.rounds || [];
    return (
      <div className="bracket-card">
        <h4>{title}</h4>
        {rounds.map((round, ri) => (
          <div key={ri} className="bracket-round">
            <h5>{bracketRoundName(rounds.length, ri, t)}</h5>
            {round.matches.map((m) => (
              <div key={m.id} className="bracket-match">
                <span>{m.p1 ? playerById(m.p1)?.name : m.bye ? t("bye_label") : "?"}</span>
                <span>{m.s1 ?? ""} - {m.s2 ?? ""}{(m.sets || []).length > 0 && <small className="set-detail"> ({m.sets.map((x) => `${x.a}-${x.b}`).join(", ")})</small>}</span>
                <span>{m.p2 ? playerById(m.p2)?.name : m.bye ? t("bye_label") : "?"}</span>
                {m.p1 && m.p2 && !m.done && (staff || mine(m)) && (
                  <ResultEditor
                    names={[playerById(m.p1)?.name, playerById(m.p2)?.name]}
                    bestOf={bestOf}
                    confirmEntry={!staff}
                    onSave={(s1, s2, sets) => saveBracketMatch(key, m.id, s1, s2, sets)}
                  />
                )}
                {(staff || (mine(m) && recentlyEntered(m))) && m.done && !m.bye && (
                  <button className="secondary small" onClick={() => saveBracketMatch(key, m.id, null, null)}>{t("pf_fix")}</button>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  };

  const bracketDone = (b) => !b || b.rounds.every((r) => r.matches.every((m) => m.done || m.bye));
  const bothDone = !!jornada.bracketGold && bracketDone(jornada.bracketGold) && bracketDone(jornada.bracketSilver);

  return (
    <div className="brackets-view">
      {renderBracket(jornada.bracketGold, "bracketGold", t("quadre_or"))}
      {renderBracket(jornada.bracketSilver, "bracketSilver", t("quadre_plata"))}
      {staff && bothDone && <button onClick={onClose}>{t("close_jornada")}</button>}
    </div>
  );
}

function MatchRow({ match, p1, p2, referee, canEdit, canFix, mine, turn, table, bestOf, confirmEntry, onSave, onReset }) {
  const { t } = useLang();
  if (match.bye) {
    return <li className="match-row bye">{p1?.name || p2?.name} — {t("bye_win")}</li>;
  }
  const editing = !match.done && canEdit;
  return (
    <li className={"match-row" + (mine ? " mine" : "") + (editing ? " editing" : "") + (referee ? " has-ref" : "")}>
      {turn ? <span className="rnd">T{turn} · M{table}</span> : table ? <span className="rnd">M{table}</span> : match.round ? <span className="rnd">R{match.round}</span> : null}
      <span>{p1?.name}</span>
      {match.done ? (
        <span className="result">
          {match.s1} - {match.s2}
          {(match.sets || []).length > 0 && (
            <small className="set-detail"> ({match.sets.map((x) => `${x.a}-${x.b}`).join(", ")})</small>
          )}
          {canFix && onReset && (
            <button className="secondary small" onClick={onReset}>{t("pf_fix")}</button>
          )}
        </span>
      ) : (
        <span className="result pending">vs</span>
      )}
      <span>{p2?.name}</span>
      {referee && !match.done && <small className="ref">⚖️ {t("pf_referee", { name: referee.name })}</small>}
      {!referee && turn && !match.done && <small className="ref" style={{ opacity: 0.7 }}>🤝 {t("pf_noref")}</small>}
      {editing && (
        <ResultEditor names={[p1?.name, p2?.name]} bestOf={bestOf} confirmEntry={confirmEntry} onSave={onSave} />
      )}
    </li>
  );
}

// Table tennis set: first to 11 with a 2-point lead (so 12-10, 13-11 ... if it goes past 10-10).
function validSet(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a === b) return false;
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return hi >= 11 && (hi === 11 ? lo <= 9 : hi - lo === 2);
}

// Match = best of 5 sets. Enter the points of every set (e.g. 11-9); sets won are derived.
function ResultEditor({ onSave, names, confirmEntry, bestOf = 5 }) {
  const need = Math.ceil(bestOf / 2);
  const { t } = useLang();
  const [rows, setRows] = useState(() => Array.from({ length: bestOf }, () => ({ a: "", b: "" })));
  const refs = useRef([]);
  const [status, setStatus] = useState("idle");
  const num = (v) => (v === "" ? NaN : Number(v));
  let w1 = 0, w2 = 0, shown = 0;
  for (let i = 0; i < bestOf; i++) {
    shown = i + 1;
    const a = num(rows[i].a), b = num(rows[i].b);
    if (!validSet(a, b)) break;
    if (a > b) w1++; else w2++;
    if (w1 === need || w2 === need) break;
  }
  const over = w1 === need || w2 === need;
  const setRow = (i, k, v) => {
    const clean = v.replace(/[^0-9]/g, "").slice(0, 2);
    setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: clean } : x)));
    if (clean.length === 2) {
      const next = k === "a" ? refs.current[i * 2 + 1] : refs.current[(i + 1) * 2];
      next?.focus();
    }
  };
  const submit = () => {
    if (!over) { alert(t("re_enter_points", { need })); return; }
    const sets = rows.slice(0, shown).map((x) => ({ a: Number(x.a), b: Number(x.b) }));
    const detail = sets.map((x) => `${x.a}-${x.b}`).join(", ");
    if (confirmEntry && !window.confirm(`${names?.[0] || ""} ${w1} - ${w2} ${names?.[1] || ""}\n(${detail})\n\n${t("re_confirm")}`)) return;
    setStatus("saving");
    (async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        try { await onSave(w1, w2, sets); return; } catch (e) {
          if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        }
      }
      setStatus("error");
    })();
  };
  return (
    <div className="result-editor">
      {rows.slice(0, shown).map((r, i) => {
        const ok = validSet(num(r.a), num(r.b));
        return (
          <div key={i} className={"set-row" + (ok ? " ok" : "")}>
            <span className="set-label">Set {i + 1}</span>
            <input ref={(el) => (refs.current[i * 2] = el)} type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="next" placeholder="0" value={r.a} onChange={(e) => setRow(i, "a", e.target.value)} />
            <span>-</span>
            <input ref={(el) => (refs.current[i * 2 + 1] = el)} type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="next" placeholder="0" value={r.b} onChange={(e) => setRow(i, "b", e.target.value)} />
          </div>
        );
      })}
      <div className="set-footer">
        <span className="set-total">{w1} - {w2}</span>
        <button disabled={!over || status === "saving"} onClick={submit}>{status === "saving" ? t("photo_saving") : t("save")}</button>
      </div>
      {status === "saving" && <p className="hint small">{t("re_saving_note")}</p>}
      {status === "error" && <p className="hint small" style={{ color: "#c0392b", fontWeight: 700 }}>⚠️ {t("re_error")}</p>}
    </div>
  );
}

function PodiumView({ jornada, players }) {
  const { t } = useLang();
  const playerById = (id) => players.find((p) => p.id === id);
  const podium = jornada.podium || computePodium(jornada) || {};
  return (
    <div className="podium-view">
      <h3>{t("podium_title")}</h3>
      {jornada.isTest && <p className="hint small">Jornada de prova: no ha canviat l'ELO ni el rànquing.</p>}
      <p>{t("podium_done")}</p>
      {podium.gold && (
        <ol className="podium-list">
          {[podium.gold?.first, podium.gold?.second, podium.gold?.third].filter(Boolean).map((id, i) => (
            <li key={id}>{i + 1}. {playerById(id)?.name}</li>
          ))}
        </ol>
      )}
      {jornada.format === "suis" && <SwissTable jornada={jornada} players={players} />}
      {podium.mvp && (
        <p className="mvp">{t("mvp_title")}: {t("mvp_line", { name: playerById(podium.mvp)?.name || "", gain: podium.mvpGain || 0 })}</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Perfil tab
// ---------------------------------------------------------------------------
// Photo that falls back to the player's initial if the image cannot be loaded.
function SafeImg({ src, name, className, onClick }) {
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [src]);
  if (!src || bad) {
    return <div className={`${className || ""} avatar-fallback perfil-avatar-empty`} onClick={onClick}>{(name || "?").slice(0, 1).toUpperCase()}</div>;
  }
  return <img src={src} alt={name} className={className} onClick={onClick} loading="lazy" decoding="async" onError={() => setBad(true)} />;
}

// Shrink any image data URL to max 256px (small JPEG, ~15 KB) so it can be stored inline in Firestore.
function shrinkDataUrl(dataUrl, max = 160) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.75));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// Downscale a photo to max 512px (JPEG) so it stays small in Firestore/Storage.
function resizeImage(file, max = 512) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
    img.src = url;
  });
}

// Evolució de l'ELO, balanç contra cada rival i ratxes.
function ProfileStats({ player, players }) {
  const { t } = useLang();
  const series = eloSeries(player);
  const h2h = headToHead(player).slice(0, 8);
  const sm = statsSummary(player);
  const nameOf = (id) => players.find((x) => x.id === id)?.name || "?";
  if (series.length < 2) return null;
  const W = 300, H = 100, pad = 8;
  const lo = Math.min(...series.map((x) => x.elo)), hi = Math.max(...series.map((x) => x.elo));
  const span = Math.max(1, hi - lo);
  const pts = series.map((x, i) => [pad + (i * (W - 2 * pad)) / (series.length - 1), H - pad - ((x.elo - lo) / span) * (H - 2 * pad)]);
  return (
    <div className="stats-box">
      <div className="elochart-box">
        <h4>{t("st_elo_evolution")}</h4>
        <svg viewBox={`0 0 ${W} ${H}`} className="elochart" role="img">
          <polyline fill="none" stroke="#F5C518" strokeWidth="2" points={pts.map((q) => q.join(",")).join(" ")} />
          {pts.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r="2.5" fill="#7B2FBE" />)}
        </svg>
        <div className="elochart-labels"><small>{Math.round(lo)}</small><small>{Math.round(hi)}</small></div>
      </div>
      <p className="hint small">
        {t("st_streak", { n: sm.currentStreak })} · {t("st_best_streak", { n: sm.bestStreak })} · {t("st_upsets", { n: sm.upsets })}
      </p>
      <div className="h2h-box">
        <h4>{t("st_h2h")}</h4>
        <ul className="h2h-list">
          {h2h.map((r) => (
            <li key={r.oppId}>
              <span>{nameOf(r.oppId)}</span>
              <span className={"h2h-record" + (r.w > r.l ? " fav" : r.w < r.l ? " unfav" : "")}>{r.w}-{r.l}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function PerfilTab({ player, players, onLogout, onUpdate, onSwitch }) {
  const { t } = useLang();
  const famEmail = (player.familyEmail || "").replace(/\s+/g, "").toLowerCase();
  const siblings = famEmail ? players.filter((x) => x.active !== false && x.id !== player.id && (x.familyEmail || "").replace(/\s+/g, "").toLowerCase() === famEmail) : [];
  const photoInput = useRef(null);
  const [savingPhoto, setSavingPhoto] = useState(false);

  const changePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!player.consent && !window.confirm(t("login_consent") + "\n\n" + t("login_consent_minor"))) return;
    setSavingPhoto(true);
    try {
      const selfieUrl = await shrinkDataUrl(await resizeImage(file));
      await updateDoc(doc(db, "players", player.id), { selfieUrl, consent: true });
      onUpdate({ ...player, selfieUrl, consent: true });
    } catch {
      alert(t("err_photo"));
    }
    setSavingPhoto(false);
  };
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(player.name);
  const [club, setClub] = useState(player.club || "");
  const [hand, setHand] = useState(player.hand || player.ma || "dreta");
  const [style, setStyle] = useState(player.style || player.estil || "allround");
  const [nickname, setNickname] = useState(player.nickname || "");
  const [emailEdit, setEmailEdit] = useState(player.familyEmail || "");

  const div = divisionFor(player.elo || ELO_START);
  const badges = player.earnedBadges || [];

  const saveInfo = async () => {
    try {
      const nick = nickname.replace(/["“”]/g, "").trim().slice(0, 20);
      setNickname(nick);
      const em = emailEdit.replace(/\s+/g, "").toLowerCase();
      if (em && !/^[^@]+@[^@]+\.[^@]+$/.test(em)) {
        alert("El correu no és vàlid.");
        return;
      }
      const upd = { club, hand, style, nickname: nick, ...(em ? { familyEmail: em } : {}) };
      await updateDoc(doc(db, "players", player.id), upd);
      onUpdate({ ...player, ...upd });
    } catch {
      alert(t("err_saveinfo"));
    }
  };

  const saveName = async () => {
    if (!name.trim()) return;
    try {
      await updateDoc(doc(db, "players", player.id), { name: name.trim() });
      onUpdate({ ...player, name: name.trim() });
      setEditingName(false);
    } catch {
      alert(t("err_savename"));
    }
  };

  return (
    <div className="perfil-tab">
      <div className="cromo-wrap"><Cromo player={player} /></div>
      <div className="perfil-header">
        {(player.selfieUrl || player.photoURL) ? (
          <SafeImg src={player.selfieUrl || player.photoURL} name={player.name} className="perfil-avatar" onClick={() => photoInput.current?.click()} />
        ) : (
          <div className="perfil-avatar perfil-avatar-empty" onClick={() => photoInput.current?.click()}>{(player.name || "?").slice(0, 1).toUpperCase()}</div>
        )}
        <input ref={photoInput} type="file" accept="image/*" style={{ display: "none" }} onChange={changePhoto} />
        <button className="secondary small photo-btn" disabled={savingPhoto} onClick={() => photoInput.current?.click()}>
          📷 {savingPhoto ? t("photo_saving") : (player.selfieUrl || player.photoURL) ? t("photo_change") : t("photo_add")}
        </button>
        {editingName ? (
          <span>
            <input value={name} onChange={(e) => setName(e.target.value)} />
            <button onClick={saveName}>{t("save")}</button>
          </span>
        ) : (
          <h2 onClick={() => setEditingName(true)}>{player.name}{player.nickname ? <span className="nick"> "{player.nickname}"</span> : null}</h2>
        )}
        <p className="division-badge">{div.icon} {t(`division_${div.key}`)}</p>
        <p className="elo-line">{Math.round(player.elo || ELO_START)} ELO · {t("peak_elo")}: {Math.round(peakEloFor(player))}</p>
        {player.federationRequestStatus === "pending" && !player.federat && (
          <p className="tag pending-federation">{t("federation_pending_tag")}</p>
        )}
      </div>

      <div className="stats-row">
        <div><b>{player.wins || 0}</b> {t("victories")}</div>
        <div><b>{player.losses || 0}</b> {t("defeats")}</div>
      </div>

      {(player.seasonAwards || []).length > 0 && (
        <div className="trophies">
          <p>{t("trophies_label")}</p>
          {player.seasonAwards.map((a, i) => (
            <span key={i} className="trophy">S{a.season} #{a.position}</span>
          ))}
        </div>
      )}

      <div className="playerinfo-box">
        <h4>{t("playerinfo_title")}</h4>
        <label>Correu (el que fas servir per entrar)</label>
        <input type="email" value={emailEdit} onChange={(e) => setEmailEdit(e.target.value)} />
        <label>{t("playerinfo_nick")}</label>
        <input value={nickname} maxLength={20} placeholder={t("playerinfo_nick_ph")} onChange={(e) => setNickname(e.target.value)} />
        <label>{t("playerinfo_club")}</label>
        <input value={club} placeholder={t("playerinfo_club_ph")} onChange={(e) => setClub(e.target.value)} />
        <label>{t("playerinfo_hand")}</label>
        <select value={hand} onChange={(e) => setHand(e.target.value)}>
          <option value="dreta">{t("ma_dreta")}</option>
          <option value="esquerra">{t("ma_esquerra")}</option>
        </select>
        <label>{t("playerinfo_style")}</label>
        <select value={style} onChange={(e) => setStyle(e.target.value)}>
          <option value="allround">{t("estil_allround")}</option>
          <option value="atac">{t("estil_atac")}</option>
          <option value="defensiu">{t("estil_defensiu")}</option>
        </select>
        <button onClick={saveInfo}>{t("save")}</button>
      </div>

      <div className="badges-box">
        <h4>{t("badges_title")}</h4>
        <div className="badges-grid">
          {Object.keys(BADGE_ICONS).map((key) => {
            const earned = badges.includes(key);
            const i18nKey = badgeI18nKey(key);
            return (
              <div key={key} className={`badge ${earned ? "earned" : "locked"}`} title={t(`badge_${i18nKey}_desc`)}>
                <span className="badge-icon">{BADGE_ICONS[key]}</span>
                <span className="badge-name">{t(`badge_${i18nKey}_name`)}</span>
              </div>
            );
          })}
        </div>
      </div>

      <ProfileStats player={player} players={players} />

      <div className="history-box">
        <h4>{t("history_title")}</h4>
        {(player.matchHistory || []).length === 0 ? (
          <p className="empty">{t("history_empty")}</p>
        ) : (
          <ul className="history-list">
            {(player.matchHistory || []).slice().reverse().map((m, i) => {
              const d = m.eloBefore != null && m.eloAfter != null ? Math.round(m.eloAfter - m.eloBefore) : null;
              return (
                <li key={i} className={m.result === "win" ? "win" : "loss"}>
                  <span className="hres">{m.result === "win" ? "V" : "D"}</span>
                  <span className="hmid"><span className="hopp">{players.find((p) => p.id === m.opponentId)?.name || "?"}</span></span>
                  <span className="hright"><span className="hscore">{m.s1}-{m.s2}</span>{d != null && <span className={"helo " + (d >= 0 ? "up" : "down")}> {d >= 0 ? "+" : ""}{d}</span>}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {siblings.length > 0 && (
        <div className="family-card card">
          <h4>{t("perfil_switch")}</h4>
          <ul className="family-switch-list">
            {siblings.map((x) => (
              <li key={x.id}>
                <span className="inscrit-name">{x.name}</span>
                <button className="smallbtn" onClick={() => { onSwitch(x); window.scrollTo(0, 0); }}>{t("perfil_switch_btn")}</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button className="logout-btn" onClick={onLogout}>{t("perfil_logout")}</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Normes tab
// ---------------------------------------------------------------------------
export function NormesTab() {
  const { t, lang } = useLang();
  return (
    <div className="normes-tab">
      <h2>{t("normes_title")}</h2>
      <section>
        <h3>{FAQ_TITLE[lang] || FAQ_TITLE.ca}</h3>
        {getFaq(lang, { jornada: JORNADA_PRICE, afi: AFI_LICENSE_PRICE, max: MAX_PARTICIPANTS, wait: MAX_WAITLIST }).map(([q, a], i) => (
          <details key={i} className="faq-item">
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
      <section>
        <h3>{t("normes_howworks_title")}</h3>
        <p>{t("normes_1")}</p>
        <p>{t("normes_4")}</p>
      </section>
      <section>
        <h3>{t("normes_price_title")}</h3>
        <p>{t("normes_2")}</p>
      </section>
      <section>
        <h3>{t("normes_elo_title")}</h3>
        <p>{t("normes_3")}</p>
        <p>{t("normes_6")}</p>
      </section>
      <section>
        <h3>{t("normes_results_title")}</h3>
        <p>{t("normes_5")}</p>
      </section>
      <section>
        <h3>{t("normes_finals_title")}</h3>
        <p>{t("normes_finals_desc")}</p>
      </section>
      <section>
        <h3>{t("normes_zones_title")}</h3>
        <p>{t("normes_zones_desc")}</p>
      </section>
      <section>
        <h3>{t("normes_trophies_title")}</h3>
        <p>{t("normes_trophies_desc", { first: SEASON_AWARD_BONUS[1], second: SEASON_AWARD_BONUS[2], third: SEASON_AWARD_BONUS[3] })}</p>
      </section>
      <section className="badges-ref-card">
        <h3>{t("badges_ref_title")}</h3>
        <p>{t("badges_ref_desc")}</p>
        <ul className="badges-ref-list">
          {Object.keys(BADGE_ICONS).map((key) => {
            const i18nKey = badgeI18nKey(key);
            return (
              <li key={key}>
                <span className="badges-ref-icon">{BADGE_ICONS[key]}</span>
                <span className="badges-ref-text">
                  <span className="badges-ref-name">{t(`badge_${i18nKey}_name`)}</span>
                  <br />
                  {t(`badge_${i18nKey}_desc`)}
                </span>
                <span className="badges-ref-points">+{BADGE_POINTS[key]}</span>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h3>{t("normes_location_title")}</h3>
        <p>{t("normes_location")}</p>
      </section>
      <section>
        <h3>{t("normes_rights_title")}</h3>
        <p>{t("normes_rights_text")}</p>
        <p>
          <a className="smallbtn" href="/privacitat.html" target="_blank" rel="noreferrer">
            {t("privacy_policy_link")}
          </a>
        </p>
      </section>
      <p className="copyright">{t("copyright")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Admin panels: player management, quota summary, reset stats, season
// ---------------------------------------------------------------------------

function EmailsPanel({ players, jornadas }) {
  const [onlyPending, setOnlyPending] = useState(true);
  const [msg, setMsg] = useState("");
  const [shown, setShown] = useState("");
  const nextJ = pickNextJornada(jornadas);
  const joined = new Set([...(nextJ?.participants || []), ...(nextJ?.waitlist || [])].map((p) => p.playerId));
  const list = players.filter((p) => p.active !== false && p.familyEmail && (!onlyPending || !nextJ || !joined.has(p.id)));
  const emails = [...new Set(list.map((p) => p.familyEmail.trim().toLowerCase()))];
  const text = emails.join(", ");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg(emails.length + " emails copiats. Enganxa'ls al camp CCO (còpia oculta) del correu.");
      setShown("");
    } catch {
      setMsg("No s'ha pogut copiar automàticament: selecciona i copia el text de sota.");
      setShown(text);
    }
  };
  return (
    <div className="quota-panel">
      <h4>Emails de les famílies</h4>
      <label className="checkbox-line">
        <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
        Només els que encara no estan apuntats a la propera jornada
      </label>
      <p className="hint small">{emails.length} emails ({list.length} perfils)</p>
      <button className="secondary small" disabled={!emails.length} onClick={copy}>Copiar emails</button>
      <p className="hint small">Posa'ls sempre a CCO (còpia oculta) perquè no es vegin entre ells.</p>
      {msg && <p className="hint small">{msg}</p>}
      {shown && <textarea readOnly value={shown} rows={4} style={{ width: "100%" }} onFocus={(e) => e.target.select()} />}
    </div>
  );
}

// Revisió ràpida per a l'admin: perfils repetits, jugadors sense correu i jornades amb dades estranyes.
function ReviewPanel({ admin, players, jornadas, onFocus }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [emailFor, setEmailFor] = useState({});
  const dups = useMemo(() => duplicateCandidates(players), [players]);
  const noEmail = useMemo(() => playersWithoutEmail(players), [players]);
  const ids = useMemo(() => new Set(players.map((p) => p.id)), [players]);
  const oddJornadas = useMemo(() => {
    const out = [];
    const today = new Date().toISOString().slice(0, 10);
    jornadas.forEach((j) => {
      const parts = (j.participants || []).map((x) => x.playerId);
      const missing = parts.filter((id) => !ids.has(id));
      if (missing.length) out.push({ j, msg: t("rv_j_missing", { n: missing.length }) });
      if (new Set(parts).size !== parts.length) out.push({ j, msg: t("rv_j_dup") });
      if (j.status === "inscripcio" && j.date && j.date < today && (parts.length > 0)) out.push({ j, msg: t("rv_j_stale") });
      if (j.status === "tancada" && !j.isTest && !(j.podium) && j.format !== "nivellats") out.push({ j, msg: t("rv_j_nopodium") });
    });
    return out;
  }, [jornadas, ids, t]);
  const total = dups.length + noEmail.length + oddJornadas.length;

  const saveEmail = async (p) => {
    const v = (emailFor[p.id] || "").trim().toLowerCase();
    if (!v.includes("@")) { alert(t("err_name_email")); return; }
    try { await adminWrite(admin, [opUpd(`players/${p.id}`, { familyEmail: v })]); setEmailFor((m) => ({ ...m, [p.id]: "" })); }
    catch (e) { alert(e?.message || e); }
  };

  return (
    <div className="review-panel">
      <h4 onClick={() => setOpen(!open)} style={{ cursor: "pointer" }}>
        {t("rv_title")} {total ? <span className="rv-badge">{total}</span> : <span className="rv-ok">✓</span>}
      </h4>
      {open && (
        <div>
          {total === 0 && <p className="hint">{t("rv_all_ok")}</p>}
          {dups.length > 0 && (
            <div>
              <p><strong>{t("rv_dups")}</strong></p>
              <ul>
                {dups.map((g, i) => (
                  <li key={i}>
                    {g.players.map((p) => `${p.name} (${p.familyEmail || "—"}, ${p.played || 0} ${t("rv_matches")})`).join("  ↔  ")}
                    {" "}<button className="smallbtn" onClick={() => onFocus(g.players.map((p) => p.id))}>{t("rv_show")}</button>
                  </li>
                ))}
              </ul>
              <p className="hint small">{t("rv_dups_hint")}</p>
            </div>
          )}
          {noEmail.length > 0 && (
            <div>
              <p><strong>{t("rv_noemail")}</strong></p>
              <ul>
                {noEmail.map((p) => (
                  <li key={p.id}>
                    {p.name}{" "}
                    <input type="email" placeholder="email" value={emailFor[p.id] || ""} onChange={(e) => setEmailFor((m) => ({ ...m, [p.id]: e.target.value }))} />
                    <button className="smallbtn" onClick={() => saveEmail(p)}>{t("save")}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {oddJornadas.length > 0 && (
            <div>
              <p><strong>{t("rv_jornadas")}</strong></p>
              <ul>{oddJornadas.map((o, i) => <li key={i}>{o.j.name} ({o.j.date}): {o.msg}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Reduïx les fotos antigues (que pesen molt) perquè l'app carregui més ràpid.
function PhotoOptimizer({ admin, players }) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const heavy = players.filter((p) => (p.selfieUrl || "").startsWith("data:") && p.selfieUrl.length > 9000);
  const kb = (n) => Math.round(n / 1024);
  const run = async () => {
    if (!heavy.length) return;
    setBusy(true);
    let before = 0, after = 0, done = 0;
    try {
      for (let i = 0; i < heavy.length; i += 15) {
        const chunk = heavy.slice(i, i + 15);
        const ops = [];
        for (const p of chunk) {
          const small = await shrinkDataUrl(p.selfieUrl);
          if (small.length < p.selfieUrl.length) {
            before += p.selfieUrl.length; after += small.length; done++;
            ops.push(opUpd(`players/${p.id}`, { selfieUrl: small }));
          }
        }
        if (ops.length) await adminWrite(admin, ops);
      }
      setMsg(t("ph_done", { n: done, before: kb(before), after: kb(after) }));
    } catch (e) { setMsg((e?.message || String(e))); }
    setBusy(false);
  };
  return (
    <div className="photo-opt">
      <h4>{t("ph_title")}</h4>
      <p className="hint small">{t("ph_desc", { n: heavy.length })}</p>
      <button className="secondary" disabled={busy || !heavy.length} onClick={run}>{busy ? "…" : t("ph_btn")}</button>
      {msg && <p className="hint small">{msg}</p>}
    </div>
  );
}

function AdminPanel({ admin, players, jornadas, onExit, onImpersonate }) {
  const { t } = useLang();
  const [resetStep, setResetStep] = useState(0);
  const [focusIds, setFocusIds] = useState(null);

  if (admin.type === "venue") {
    const venue = VENUES[admin.venueKey];
    const pending = jornadas
      .filter((j) => j.venueKey === admin.venueKey && !j.isTest)
      .reduce((sum, j) => sum + (j.participants || []).filter((p) => !p.paid).length, 0);
    return (
      <div className="admin-panel">
        <p>{venue?.name}</p>
        <p>{pending} {t("inscrits_suffix")} pendents de pagament</p>
        <button onClick={onExit}>{t("admin_exit")}</button>
      </div>
    );
  }

  if (admin.type !== "master") {
    return (
      <div className="admin-panel">
        <button onClick={onExit}>{t("admin_exit")}</button>
      </div>
    );
  }

  const quotaByVenue = {};
  Object.entries(VENUES).forEach(([key, v]) => {
    quotaByVenue[key] = { name: v.name, total: 0 };
  });
  jornadas.forEach((j) => {
    if (j.isTest) return;
    const v = VENUES[j.venueKey];
    if (!v) return;
    const paidCount = (j.participants || []).filter((p) => p.paid).length;
    quotaByVenue[j.venueKey].total += paidCount * v.quotaClub;
  });

  const doReset = async () => {
    if (resetStep === 0) {
      if (!window.confirm(t("reset_stats_confirm", { n: players.length }))) return;
      setResetStep(1);
      return;
    }
    if (!window.confirm(t("reset_stats_confirm2"))) return;
    const ops = players.map((p) => opUpd(`players/${p.id}`, {
      elo: ELO_START,
      peakElo: ELO_START,
      wins: 0,
      losses: 0,
      played: 0,
      earnedBadges: [],
      matchHistory: [],
      opponents: [],
      seasonAwards: [],
    }));
    try {
      await adminWrite(admin, ops);
      alert(t("reset_stats_done"));
    } catch {
      alert(t("reset_stats_error"));
    }
    setResetStep(0);
  };

  return (
    <div className="admin-panel master">
      <h3>{t("admin_active")}</h3>

      <ReviewPanel admin={admin} players={players} jornadas={jornadas} onFocus={setFocusIds} />

      <EmailsPanel players={players} jornadas={jornadas} />

      <div className="quota-panel">
        <h4>{t("ad_quota_title")}</h4>
        <ul>
          {Object.entries(quotaByVenue).map(([key, v]) => (
            <li key={key}>{v.name}: {v.total}€</li>
          ))}
        </ul>
      </div>

      <div className="pm-panel">
        <h4>{t("pm_title")}</h4>
        <p>{t("pm_desc", { n: players.length })}</p>
        {focusIds && <p><button className="smallbtn" onClick={() => setFocusIds(null)}>{t("rv_show_all")}</button></p>}
        <ul>
          {players.filter((p) => !focusIds || focusIds.includes(p.id)).map((p) => (
            <PlayerManageRow key={p.id} player={p} players={players} admin={admin} onImpersonate={onImpersonate} />
          ))}
        </ul>
      </div>

      <PhotoOptimizer admin={admin} players={players} />

      <div className="reset-stats-panel">
        <h4>{t("reset_stats_title")}</h4>
        <p>{t("reset_stats_desc")}</p>
        <button className="danger" onClick={doReset}>{t("reset_stats_btn")}</button>
      </div>

      <button onClick={onExit}>{t("admin_exit")}</button>
    </div>
  );
}

function PlayerManageRow({ player, players = [], admin, onImpersonate }) {
  const { t } = useLang();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [keepId, setKeepId] = useState("");
  const [useMyEmail, setUseMyEmail] = useState(false);
  const [mergeBusy, setMergeBusy] = useState(false);
  const [editingFed, setEditingFed] = useState(false);
  const [fedNum, setFedNum] = useState(player.federatNumber || "");

  const toggle = async () => {
    const action = player.active === false ? t("pm_confirm_reactivate") : t("pm_confirm_deactivate");
    if (!window.confirm(t("pm_confirm_q", { action, name: player.name, email: player.familyEmail }))) return;
    try {
      await adminWrite(admin, [opUpd(`players/${player.id}`, { active: player.active === false })]);
    } catch {
      alert(t("pm_error"));
    }
  };

  const saveFederation = async () => {
    try {
      await adminWrite(admin, [opUpd(`players/${player.id}`, {
        federatNumber: fedNum.trim() || null,
        federat: !!fedNum.trim(),
        federationRequestStatus: fedNum.trim() ? "confirmed" : player.federationRequestStatus || null,
      })]);
      setEditingFed(false);
    } catch (e) { alert(e?.message || e); }
  };

  // Fusiona aquest perfil (duplicat) dins d'un altre (el que es queda) i l'esborra.
  const mergeInto = async () => {
    const keeper = players.find((x) => x.id === keepId);
    if (!keeper || keeper.id === player.id) return;
    const merged = mergePlayerStats(keeper, player);
    const msg = `Fusionar "${player.name}" (${player.familyEmail || "sense correu"}) DINS DE "${keeper.name}" (${keeper.familyEmail || "sense correu"}).\n\n` +
      `Es queda: ${keeper.name} amb TOT l'historial sumat: ${merged.played} partits (${merged.wins} V, ${merged.losses} D), ${Math.round(merged.elo)} ELO (abans ${Math.round(keeper.elo || ELO_START)}).\n` +
      `S'esborra el perfil: ${player.name} (${player.familyEmail || "sense correu"}).\n` +
      (useMyEmail ? `El correu del perfil que es queda passarà a ser ${player.familyEmail}.\n` : "") +
      `\nAixò NO es pot desfer. Continuar?`;
    if (!window.confirm(msg)) return;
    setMergeBusy(true);
    try {
      const swap = (v) => {
        if (v === player.id) return keeper.id;
        if (Array.isArray(v)) return v.map(swap);
        if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) o[k] = swap(v[k]); return o; }
        return v;
      };
      const dedupe = (arr) => {
        const seen = new Set();
        return (arr || []).filter((x) => { if (!x || seen.has(x.playerId)) return false; seen.add(x.playerId); return true; });
      };
      const snap = await getDocs(collection(db, "jornadas"));
      const ops = [];
      for (const d of snap.docs) {
        const data = d.data();
        const upd = {};
        for (const f of ["participants", "waitlist", "groups", "groupsR2", "swissRounds", "bracketGold", "bracketSilver", "podium"]) {
          if (data[f] === undefined || data[f] === null) continue;
          if (JSON.stringify(data[f]).includes(player.id)) upd[f] = swap(data[f]);
        }
        if (upd.participants) upd.participants = dedupe(upd.participants);
        if (upd.waitlist) upd.waitlist = dedupe(upd.waitlist);
        if (Object.keys(upd).length) ops.push(opUpd(`jornadas/${d.id}`, upd));
      }
      const fill = { ...merged };
      if (!keeper.selfieUrl && player.selfieUrl) fill.selfieUrl = player.selfieUrl;
      if (!keeper.federatNumber && player.federatNumber) { fill.federatNumber = player.federatNumber; fill.federat = true; }
      if (!keeper.club && player.club) fill.club = player.club;
      if (!keeper.nickname && player.nickname) fill.nickname = player.nickname;
      if (useMyEmail && player.familyEmail) fill.familyEmail = player.familyEmail.trim().toLowerCase();
      if (Object.keys(fill).length) ops.push(opUpd(`players/${keeper.id}`, fill));
      ops.push(opDel(`players/${player.id}`));
      await adminWrite(admin, ops);
    } catch (e) {
      alert("No s'ha pogut fusionar: " + (e?.message || e));
      setMergeBusy(false);
    }
  };

  const deletePlayer = async () => {
    if (!window.confirm(t("pm_confirm_delete", { name: player.name, email: player.familyEmail }))) return;
    if (!window.confirm(t("pm_confirm_delete2"))) return;
    try {
      await adminWrite(admin, [opDel(`players/${player.id}`)]);
    } catch {
      alert(t("pm_delete_error"));
    }
  };

  return (
    <li>
      {player.name}
      {player.active === false && <span className="tag">{t("pm_off_tag")}</span>}
      {player.federationRequestStatus === "pending" && !player.federat && (
        <span className="tag pending-federation">{t("federation_pending_tag")}</span>
      )}
      {player.federationRequestStatus === "club" && !player.federat && (
        <span className="tag pending-federation">{t("club_license_tag")}</span>
      )}
      {onImpersonate && (
        <button className="secondary small" onClick={() => onImpersonate(player)}>Entrar com a</button>
      )}
      <button onClick={toggle}>{player.active === false ? t("pm_reactivate") : t("pm_deactivate")}</button>
      {editingFed ? (
        <span className="fed-editor">
          <input
            value={fedNum}
            placeholder={t("reg_federat_ph")}
            onChange={(e) => setFedNum(e.target.value)}
          />
          <button onClick={saveFederation}>{t("save")}</button>
        </span>
      ) : (
        <button className="secondary small" onClick={() => setEditingFed(true)}>
          {player.federat ? `#${player.federatNumber}` : t("reg_federat_label")}
        </button>
      )}
      <button className="secondary small" onClick={() => setMergeOpen((v) => !v)}>{t("ad_merge_btn")}</button>
      {mergeOpen && (
        <div className="merge-box">
          <p className="hint small">Aquest perfil ({player.name}) s'esborrarà i tot passarà al perfil que triïs aquí:</p>
          <select value={keepId} onChange={(e) => setKeepId(e.target.value)}>
            <option value="">— tria el perfil que es queda —</option>
            {players
              .filter((x) => x.id !== player.id)
              .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
              .map((x) => (
                <option key={x.id} value={x.id}>{x.name} · {x.familyEmail || "sense correu"} · {x.played || 0} partits</option>
              ))}
          </select>
          <label className="checkbox-line">
            <input type="checkbox" checked={useMyEmail} onChange={(e) => setUseMyEmail(e.target.checked)} />
            Posar el correu d'aquest perfil ({player.familyEmail || "—"}) al que es queda
          </label>
          <button className="danger small" disabled={!keepId || mergeBusy} onClick={mergeInto}>
            {mergeBusy ? "…" : t("ad_merge_go")}
          </button>
        </div>
      )}
      <button className="danger small" onClick={deletePlayer}>
        {t("pm_delete")}
      </button>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Admin PIN entry (shown in Perfil tab or a small gear icon)
// ---------------------------------------------------------------------------
function AdminGate({ admin, setAdmin }) {
  const { t } = useLang();
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);

  if (admin) return null;

  const submit = async () => {
    if (checking) return;
    setChecking(true);
    const resolved = await resolvePin(pin);
    setChecking(false);
    if (resolved) {
      setAdmin(resolved);
      setPin("");
      setError(false);
    } else {
      setError(true);
    }
  };

  return (
    <div className="admin-gate">
      <p>{t("admin_access")}</p>
      <input
        type="password"
        placeholder={t("admin_pin_ph")}
        value={pin}
        onChange={(e) => setPin(e.target.value)}
      />
      <button disabled={checking} onClick={submit}>{t("admin_enter")}</button>
      {error && <p className="error">{t("admin_wrong_pin")}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Next-jornada banner: always-visible sign-up shortcut shown above every tab
// ---------------------------------------------------------------------------
function NextJornadaBanner({ player, players, jornadas, onOpen }) {
  const { t, lang } = useLang();
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const j = (jornadas || [])
    .filter((x) => x.status === "inscripcio" && !x.isTest && (x.date || "") >= today)
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""))[0];
  if (!j || !player) return null;

  const participants = j.participants || [];
  const waitlist = j.waitlist || [];
  const isIn = participants.some((p) => p.playerId === player.id);
  const isWait = waitlist.some((p) => p.playerId === player.id);
  const full = participants.length >= MAX_PARTICIPANTS;
  const schedule = j.schedule || scheduleForDate(j.date);
  const locale = lang === "ca" ? "ca-ES" : lang === "es" ? "es-ES" : "en-GB";
  const dateTxt = new Date(j.date + "T00:00:00").toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const qualified = !j.isFinal || (players || [])
    .filter((p) => p.active !== false)
    .sort((a, b) => (b.elo || ELO_START) - (a.elo || ELO_START))
    .slice(0, FINAL_SPOTS)
    .some((p) => p.id === player.id);

  const join = async () => {
    setBusy(true);
    try {
      const jref = doc(db, "jornadas", j.id);
      if (full) {
        if (waitlist.length >= MAX_WAITLIST) {
          alert(t("jornada_full"));
        } else {
          await updateDoc(jref, { waitlist: arrayUnion({ playerId: player.id, joinedAt: Date.now() }) });
          alert(t("added_to_waitlist", { pos: waitlist.length + 1 }));
        }
      } else {
        await updateDoc(jref, {
          participants: arrayUnion({ playerId: player.id, confirmed: true, paid: false, joinedAt: Date.now() }),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="next-banner">
      <div className="next-banner-top">
        <span className="next-banner-title">{t("next_jornada_title")}{j.isFinal ? t("tag_final") : ""}</span>
        <span className="next-banner-spots">{t("next_jornada_spots", { n: participants.length, max: MAX_PARTICIPANTS })}</span>
      </div>
      <div className="next-banner-date">{dateTxt}</div>
      <div className="next-banner-meta">
        {schedule.end
          ? hoursText(schedule, t)
          : t("next_jornada_open", { opening: schedule.opening, start: schedule.start })}
        {j.responsible ? ` · ${t("jr_responsible", { name: j.responsible })}` : ""}
      </div>
      {isIn ? (
        <p className="next-banner-ok">{t("next_jornada_joined")}</p>
      ) : isWait ? (
        <p className="next-banner-ok">{t("next_jornada_waitlisted")}</p>
      ) : j.isFinal ? (
        <p className="next-banner-ok">{qualified ? t("final_you_in", { n: FINAL_SPOTS }) : t("final_not_qualified", { n: FINAL_SPOTS })}</p>
      ) : (
        <button className="next-banner-btn" disabled={busy} onClick={join}>
          {full ? t("next_jornada_join_wait") : t("next_jornada_join", { price: JORNADA_PRICE })}
        </button>
      )}
      <button className="next-banner-link" onClick={onOpen}>{t("next_jornada_see")} ›</button>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Pantalla de TV / projector: /?tv=1  (només lectura, sense login, s'actualitza sola)
// ---------------------------------------------------------------------------
function TvScreen() {
  const { t } = useLang();
  const { players } = usePlayers();
  const { jornadas } = useJornadas();
  const [now, setNow] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 20000); return () => clearInterval(i); }, []);
  const forced = new URLSearchParams(window.location.search).get("j");
  const j = (forced && jornadas.find((x) => x.id === forced)) || liveJornada(jornadas);
  const nameOf = (id) => players.find((p) => p.id === id)?.name || "?";
  const clock = now.toLocaleTimeString("ca-ES", { hour: "2-digit", minute: "2-digit" });

  if (!j) {
    const top = [...players].filter((p) => (p.played || 0) > 0 && p.active !== false).sort((a, b) => (b.elo || 0) - (a.elo || 0)).slice(0, 10);
    const next = pickNextJornada(jornadas);
    return (
      <div className="tv">
        <header><h1>TT Circuit</h1><span>{clock}</span></header>
        {next && <h2 className="tv-next">{t("tv_next_jornada")}: {next.name} · {next.date}</h2>}
        <h3>{t("tv_ranking")}</h3>
        <ol className="tv-rank">{top.map((p) => <li key={p.id}><span>{p.name}</span><b>{Math.round(p.elo)}</b></li>)}</ol>
      </div>
    );
  }

  const playing = nowPlaying(j);
  const turn = playing[0]?.kind === "group" ? playing[0].turn : null;
  const upNext = turn != null
    ? pendingMatches(j).filter((x) => x.kind === "group" && x.turn === turn + 1).sort((a, b) => (a.table || 0) - (b.table || 0))
    : [];
  const recent = recentResults(j, 6);
  const fields = [["groups", "A"], ["groupsR2", "N"]];
  return (
    <div className="tv">
      <header>
        <h1>{j.name}{j.isTest ? " (prova)" : ""}</h1>
        <span className="tv-status">{t(`status_${j.status}`)}{turn != null ? ` · ${t("mn_turn")} ${turn}` : ""}{playing[0]?.kind === "swiss" ? ` · ${t("mn_round")} ${playing[0].round}` : ""}</span>
        <span className="tv-clock">{clock}</span>
      </header>
      <div className="tv-body">
        <section className="tv-now">
          <h3>{t("tv_now")}</h3>
          {playing.length === 0 && <p className="tv-empty">{t("tv_waiting")}</p>}
          <div className="tv-tables">
            {playing.map((x) => (
              <div key={x.m.id} className="tv-table">
                <div className="tv-tnum">{x.table ? `${t("mn_table")} ${x.table}` : x.group}</div>
                <div className="tv-names"><span>{nameOf(x.m.p1)}</span><i>vs</i><span>{nameOf(x.m.p2)}</span></div>
                {x.m.refereeId && <small>⚖️ {nameOf(x.m.refereeId)}</small>}
              </div>
            ))}
          </div>
          {upNext.length > 0 && (
            <>
              <h3>{t("tv_next")}</h3>
              <div className="tv-upnext">
                {upNext.map((x) => <span key={x.m.id}>{t("mn_table")} {x.table}: {nameOf(x.m.p1)} – {nameOf(x.m.p2)}</span>)}
              </div>
            </>
          )}
        </section>
        <section className="tv-standings">
          <h3>{t("tv_standings")}</h3>
          {j.format === "suis" ? (
            <ol className="tv-rank">
              {swissStandings(j).slice(0, 12).map((r) => <li key={r.playerId}><span>{nameOf(r.playerId)}</span><b>{r.wins}-{r.losses}</b></li>)}
            </ol>
          ) : (
            fields.map(([f, pre]) => (j[f] || []).map((g, gi) => (
              <div key={g.id} className="tv-group">
                <h4>{f === "groupsR2" ? `${t("gv_level")} ${gi + 1}` : `${t("gv_group")} ${String.fromCharCode(65 + gi)}`}</h4>
                <ol className="tv-rank">
                  {groupStandings(g).map((r) => <li key={r.playerId}><span>{nameOf(r.playerId)}</span><b>{r.wins}-{r.losses}</b></li>)}
                </ol>
              </div>
            )))
          )}
        </section>
      </div>
      {recent.length > 0 && (
        <footer className="tv-recent">
          {recent.map((m) => <span key={m.id}>{nameOf(m.p1)} <b>{m.s1}-{m.s2}</b> {nameOf(m.p2)}</span>)}
        </footer>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// App shell
// ---------------------------------------------------------------------------
function AppShell() {
  const { t } = useLang();
  const [player, setPlayer] = usePersistedPlayer();
  const [admin, setAdmin] = useAdminMode();
  const [tab, setTab] = useState(() => {
    // Supports PWA shortcuts (manifest.json) that deep-link to a tab, e.g. /?tab=jornades
    const requested = new URLSearchParams(window.location.search).get("tab");
    return ["ranking", "jornades", "perfil", "normes", "admin"].includes(requested) ? requested : "ranking";
  });
  const { players, loading: playersLoading } = usePlayers();
  const { jornadas, loading: jornadasLoading, loadHistoric } = useJornadas();

  const liveePlayer = player ? players.find((p) => p.id === player.id) || player : null;

  // if the profile was deleted or merged by the admin, drop the stale local copy
  useEffect(() => {
    if (!playersLoading && player && players.length > 0 && !players.some((p) => p.id === player.id)) setPlayer(null);
  }, [playersLoading, players, player]);

  if (playersLoading && jornadasLoading) {
    return <div className="loading-screen">{t("loading")}</div>;
  }

  if (!player && !admin) {
    return <LoginScreen onLogin={setPlayer} jornadas={jornadas} />;
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>{t("appName")}</h1>
        <span className="club-label">{t("club")}</span>
      </header>

      <nav className="tab-nav">
        <button className={tab === "ranking" ? "active" : ""} onClick={() => setTab("ranking")}>{t("tab_ranking")}</button>
        <button className={tab === "jornades" ? "active" : ""} onClick={() => setTab("jornades")}>{t("tab_jornades")}</button>
        {liveePlayer && (
          <button className={tab === "perfil" ? "active" : ""} onClick={() => setTab("perfil")}>{t("tab_perfil")}</button>
        )}
        <button className={tab === "normes" ? "active" : ""} onClick={() => setTab("normes")}>{t("tab_normes")}</button>
        <button className={tab === "admin" ? "active" : ""} onClick={() => setTab("admin")}>
          {admin ? t("admin") : "⚙️"}
        </button>
      </nav>

      <main className="tab-content">
        {liveePlayer && tab !== "admin" && (
          <NextJornadaBanner player={liveePlayer} players={players} jornadas={jornadas} onOpen={() => setTab("jornades")} />
        )}
        {tab === "ranking" && <RankingTab players={players} jornadas={jornadas} />}
        {tab === "jornades" && (
          <JornadesTab
            player={liveePlayer}
            players={players}
            jornadas={jornadas}
            loadHistoric={loadHistoric}
            admin={admin}
          />
        )}
        {tab === "perfil" && liveePlayer && (
          <PerfilTab key={liveePlayer.id} player={liveePlayer} players={players} onLogout={() => setPlayer(null)} onUpdate={setPlayer} onSwitch={setPlayer} />
        )}
        {tab === "normes" && <NormesTab />}
        {tab === "admin" && (
          admin ? (
            <AdminPanel admin={admin} players={players} jornadas={jornadas} onExit={() => setAdmin(null)} onImpersonate={(p) => { setPlayer(p); setTab("jornades"); }} />
          ) : (
            <AdminGate admin={admin} setAdmin={setAdmin} />
          )
        )}
      </main>
    </div>
  );
}

export default function App() {
  const tv = new URLSearchParams(window.location.search).has("tv");
  return (
    <LangProvider>
      {tv ? <TvScreen /> : <AppShell />}
    </LangProvider>
  );
}
