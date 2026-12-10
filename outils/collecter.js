#!/usr/bin/env node
'use strict';
/*
 * Collecteur des publications officielles (police, agences publiques, rapports).
 *
 *   node outils/collecter.js                      relève tous les flux dus
 *   node outils/collecter.js --etat dossier       dossier de l'état (défaut : data/flux/etat)
 *   node outils/collecter.js --source id          une seule source, selon le délai demandé après un refus
 *   node outils/collecter.js --max-pages 250      plafond de pages ouvertes par passage
 *   node outils/collecter.js --depuis 2026-11-13  ignore ce qui est plus ancien (1er passage)
 *
 * Ce programme ne publie aucune fiche : il produit des SIGNAUX, notés et expliqués, qu'une
 * personne (ou Claude, à sa demande) relit avant d'en faire une fiche. Une publication
 * écartée ne laisse qu'une empreinte : ni titre, ni nom, ni lien n'en sont conservés.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const tls = require('tls');
const { execFile } = require('child_process');
const flux = require('../lib/flux');
const { publicationsActualites } = require('../lib/actualites');
const { videosDePage } = require('../lib/video-page');
const { imageDePage } = require('../lib/image-page');
const videosLues = new Map();
const imagesLues = new Map();

const racine = path.join(__dirname, '..');
const option = (nom, defaut) => {
  const i = process.argv.indexOf('--' + nom);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : defaut;
};
const dossierEtat = path.resolve(option('etat', path.join(racine, 'data', 'flux', 'etat')));
const seule = option('source', null);
// Relevé depuis ce PC : seulement les sites qui refusent les serveurs de GitHub.
const hotes = option('hotes', null) ? new RegExp(option('hotes', null)) : null;
// Point de lecture d'un pays : seulement ces sources.
const seulesIds = option('ids', null) ? new Set(option('ids', null).split(',')) : null;
const MAX_PAGES = Number(option('max-pages', 800));
const DEPUIS = option('depuis', '2026-11-13');
const LIMITE_MS = Number(option('minutes', 12)) * 60000;
const AGENT = 'VeilleMonde-collecteur/1.0 (+https://sourcedepoque.ca)';
const AGENT_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const LANGUE_HTTP = 'fr-CA';
const ENTETES_CHROME = {
  'user-agent': AGENT_CHROME + ' ' + AGENT,
  'accept-language': LANGUE_HTTP,
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/jxl,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7'
};
// Le profil Chrome a reçu un refus sur un flux RSS que cet en-tête permet de lire.
const ENTETES_XML = {
  'user-agent': AGENT,
  accept: 'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.8'
};
const ENTETES_JSON = { ...ENTETES_CHROME, accept: 'application/json,*/*;q=0.2' };
const ENTETES_PAR_TYPE = {
  robots: { 'user-agent': AGENT, accept: 'text/plain,*/*;q=0.1' },
  rss: ENTETES_XML,
  atom: ENTETES_XML,
  sitemap: ENTETES_XML,
  json: ENTETES_JSON,
  jsonauto: ENTETES_JSON
};
const entetesPour = (format) => ENTETES_PAR_TYPE[format] || ENTETES_CHROME;
const ERREURS_TRANSITOIRES = new Set(['ECONNRESET', 'EAI_AGAIN', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET']);
const STATUTS_TRANSITOIRES = new Set([408, 502, 503, 504]);
const MAX_CACHE_ROBOTS = 2 * 1024 * 1024;
const GARDE_JOURS = 120;
const GARDE_VUS_JOURS = 400;
const ESSAIS_PAGE = 4;
const debut = Date.now();
const maintenant = new Date().toISOString();

const lire = (f, defaut) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return defaut;
    throw new Error(`${f} illisible : ${err.message}`);
  }
};
function ecrire(f, v, compact) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(v, null, compact ? 0 : 1) + '\n');
  fs.renameSync(tmp, f);
}
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const jours = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

/* ---------- réseau : poli, borné, jamais de contournement ---------- */

const robots = new Map();
const cacheRobots = new Map();
const files = new Map();
// Le délai demandé par un site s'applique à ses flux et à ses pages.
const pausesHTTP = new Map();
const pagesRefusees = new Map();
const pagesEnCours = new Map();

function dateReprise(valeur) {
  if (!valeur) return 0;
  const date = /^\d+$/.test(valeur) ? Date.now() + Number(valeur) * 1000 : Date.parse(valeur);
  return Number.isFinite(date) && date < 8.64e15 ? date : 0;
}

function expirationRobots(entetes, statut) {
  const controle = entetes.get('cache-control') || '';
  const varie = (entetes.get('vary') || '').split(',').some((v) => v.trim() === '*');
  if (varie || /(?:^|,)\s*(?:no-cache|no-store|private)\b/i.test(controle)) return 0;
  const actuel = Date.now();
  const plafond = actuel + (statut === 200 ? 6 : 1) * 3600000;
  const maxAge = /(?:^|,)\s*max-age\s*=\s*"?(\d+)/i.exec(controle);
  const age = Math.max(0, Number(entetes.get('age')) || 0) * 1000;
  const expire = maxAge ? actuel + Number(maxAge[1]) * 1000 - age : Date.parse(entetes.get('expires') || '');
  return Number.isFinite(expire) ? Math.min(plafond, expire) : plafond;
}

function repriseHTTP(url) {
  if (!pausesHTTP.size) return 0;
  try {
    const reprise = pausesHTTP.get(new URL(url).origin);
    return reprise > Date.now() ? reprise : 0;
  } catch {
    return 0;
  }
}

/** Une requête à la fois par site, avec une pause entre deux. */
function parSite(hote, travail) {
  // Les parquets ukrainiens partagent une infrastructure entre leurs sous-domaines.
  const groupe = /(^|\.)gp\.gov\.ua$/.test(hote) ? 'gp.gov.ua' : hote;
  const avant = files.get(groupe) || Promise.resolve();
  const suite = avant.then(travail, travail);
  // Les sites qui nous ont déjà freinés ont droit à une pause plus longue.
  const pause = /rcmp|grc.ca|fbi.gov|dvidshub/.test(hote) ? 4000 : groupe === 'gp.gov.ua' ? 2000 : 1000;
  files.set(groupe, suite.then(() => attendre(pause), () => attendre(pause)));
  return suite;
}

async function obtenir(url, options = {}) {
  const fin = Date.now() + (options.delai || 25000);
  try {
    return await obtenirUneFois(url, options);
  } catch (err) {
    const transitoire = ERREURS_TRANSITOIRES.has(err.code) || STATUTS_TRANSITOIRES.has(err.statut);
    if (!transitoire || err.defi || err.reprise || fin - Date.now() < 4000) throw err;
    await attendre(1500);
    return obtenirUneFois(url, { ...options, delai: Math.max(1, fin - Date.now()) });
  }
}

async function obtenirUneFois(url, { entetes = {}, format = '', max = 8e6, delai = 25000 } = {}) {
  const repriseEnCours = repriseHTTP(url);
  if (repriseEnCours) throw Object.assign(new Error('délai de reprise HTTP en cours'), { enPause: true, reprise: repriseEnCours });
  const controle = new AbortController();
  const minuterie = setTimeout(() => controle.abort(), delai);
  try {
    const r = await fetch(url, {
      headers: { ...entetesPour(format), ...entetes },
      redirect: 'follow',
      signal: controle.signal
    });
    if (r.status === 304) return { statut: 304 };
    const defi = r.headers.get('cf-mitigated') === 'challenge';
    const expireRobots = format === 'robots' ? expirationRobots(r.headers, r.status) : undefined;
    if (!r.ok || defi) {
      const statut = r.ok ? 403 : r.status;
      const reprise = dateReprise(r.headers.get('retry-after')) || (statut === 429 ? Date.now() + 30 * 60000 : 0);
      if (reprise > Date.now()) {
        for (const adresse of [url, r.url]) {
          const origine = new URL(adresse).origin;
          pausesHTTP.set(origine, Math.max(reprise, pausesHTTP.get(origine) || 0));
        }
      }
      await r.body?.cancel().catch(() => {});
      throw Object.assign(new Error(`HTTP ${statut}`), {
        statut, defi, reprise, expireRobots,
        definitif: [401, 403, 451].includes(statut)
      });
    }
    const morceaux = [];
    let taille = 0;
    for await (const m of r.body) {
      taille += m.length;
      if (taille > max) throw new Error('réponse trop volumineuse');
      morceaux.push(m);
    }
    const brut = Buffer.concat(morceaux);
    const type = r.headers.get('content-type') || '';
    const jeu = /charset=["']?([\w-]+)/i.exec(type) || /^<\?xml[^>]*encoding=["']([\w-]+)/i.exec(brut.subarray(0, 200).toString('latin1'));
    let texte = '';
    try {
      texte = new TextDecoder(jeu ? jeu[1] : 'utf-8').decode(brut);
    } catch {
      texte = brut.toString('utf8');
    }
    return { statut: r.status, texte, brut, type, etag: r.headers.get('etag'), modifie: r.headers.get('last-modified'), url: r.url, expireRobots };
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('délai dépassé');
    if (err.cause?.code) throw Object.assign(new Error(err.cause.code, { cause: err }), { code: err.cause.code });
    throw err;
  } finally {
    clearTimeout(minuterie);
  }
}

/** Règles robots.txt du site pour tous les robots (ou pour nous), préfixes et « * » compris. */
function reglesRobots(texte) {
  const groupes = [];
  let courant = null;
  let dernierAgent = false;
  for (const ligne of String(texte).split(/\r?\n/)) {
    const m = /^\s*(user-agent|disallow|allow)\s*:\s*([^#]*)/i.exec(ligne);
    if (!m) continue;
    const cle = m[1].toLowerCase();
    const v = m[2].trim();
    if (cle === 'user-agent') {
      if (!dernierAgent) groupes.push((courant = { agents: [], regles: [] }));
      courant.agents.push(v.toLowerCase());
      dernierAgent = true;
    } else {
      dernierAgent = false;
      if (courant && v) courant.regles.push({ permis: cle === 'allow', v });
    }
  }
  const g = groupes.filter((x) => x.agents.some((a) => a !== '*' && AGENT.toLowerCase().includes(a)));
  return (g.length ? g : groupes.filter((x) => x.agents.includes('*'))).flatMap((x) => x.regles);
}

async function lireRobots(u) {
  const memorise = cacheRobots.get(u.origin);
  cacheRobots.delete(u.origin);
  if (memorise?.expiration > Date.now()) {
    cacheRobots.set(u.origin, memorise);
    return memorise.regles;
  }
  try {
    const r = await parSite(u.host, () => obtenir(u.origin + '/robots.txt', { format: 'robots', max: 500 * 1024, delai: 12000 }));
    if (/<(?:!doctype\s+html\b|html\b)/i.test(r.texte?.slice(0, 500) || '')) return [];
    const regles = reglesRobots(r.texte);
    if (r.statut === 200 && r.expireRobots > Date.now() && !/html/i.test(r.type)) {
      cacheRobots.set(u.origin, { expiration: r.expireRobots, regles });
    }
    return regles;
  } catch (err) {
    if (err.defi || err.reprise || !err.statut || err.statut >= 500 || [401, 429, 451].includes(err.statut)) throw err;
    if ([404, 410].includes(err.statut) && err.expireRobots > Date.now()) {
      cacheRobots.set(u.origin, { expiration: err.expireRobots, regles: [] });
    }
    return [];
  }
}

function sauvegardeRobots() {
  const entrees = [];
  let taille = 0;
  for (const entree of [...cacheRobots].reverse()) {
    if (entree[1].expiration <= Date.now()) continue;
    const octets = Buffer.byteLength(JSON.stringify(entree));
    if (taille + octets > MAX_CACHE_ROBOTS) continue;
    entrees.push(entree);
    taille += octets;
  }
  return { agent: AGENT, sites: Object.fromEntries(entrees.reverse()) };
}

async function autorise(url) {
  const u = new URL(url);
  if (!robots.has(u.origin)) robots.set(u.origin, lireRobots(u));
  const regles = await robots.get(u.origin);
  const cible = u.pathname + u.search;
  let choix = null;
  for (const r of regles) {
    const re = new RegExp('^' + r.v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\?\$$/, '$'));
    if (re.test(cible) && (!choix || r.v.length > choix.v.length || (r.v.length === choix.v.length && r.permis))) choix = r;
  }
  return !choix || choix.permis;
}

function pdfEnTexte(brut) {
  const f = path.join(os.tmpdir(), `vm-${process.pid}-${Math.random().toString(36).slice(2)}.pdf`);
  fs.writeFileSync(f, brut);
  return new Promise((resolve, reject) => {
    execFile('pdftotext', ['-l', '80', '-enc', 'UTF-8', f, '-'], { maxBuffer: 2e7, timeout: 60000 }, (err, sortie) => {
      fs.rmSync(f, { force: true });
      if (err) reject(new Error('PDF non lu'));
      else resolve(sortie.replace(/\s+/g, ' ').slice(0, 200000));
    });
  });
}

function verifierBudgetPages(budget) {
  if (budget.pages >= MAX_PAGES || Date.now() >= budget.fin) {
    throw Object.assign(new Error('limite de lecture des pages atteinte'), { budget: true });
  }
}

async function lirePage(url, budget) {
  if (pagesRefusees.has(url)) throw pagesRefusees.get(url);
  if (pagesEnCours.has(url)) return pagesEnCours.get(url);
  verifierBudgetPages(budget);
  const reprise = repriseHTTP(url);
  if (reprise) throw Object.assign(new Error('délai de reprise HTTP en cours'), { enPause: true, reprise });
  const lecture = lirePageEnLigne(url, budget).catch((err) => {
    if (err.definitif || err.statut === 429) pagesRefusees.set(url, err);
    throw err;
  }).finally(() => pagesEnCours.delete(url));
  pagesEnCours.set(url, lecture);
  return lecture;
}

async function lirePageEnLigne(url, budget) {
  if (!(await autorise(url))) throw Object.assign(new Error('robots.txt interdit cette page'), { definitif: true });
  const r = await parSite(new URL(url).host, () => {
    verifierBudgetPages(budget);
    budget.pages++;
    return obtenir(url, { max: 2e7, delai: 30000 });
  });
  if (/application\/pdf/i.test(r.type) || r.brut.subarray(0, 5).toString('latin1') === '%PDF-') return pdfEnTexte(r.brut);
  if (!/html|text|xml/i.test(r.type || 'html')) throw Object.assign(new Error('format non lu'), { definitif: true });
  const corps = flux.corpsDePage(r.texte);
  videosLues.set(url, videosDePage(r.texte, r.url || url));
  imagesLues.set(url, imageDePage(r.texte, r.url || url));
  if (corps.length < 200) throw Object.assign(new Error('page presque vide (contenu chargé par script ou bloqué)'), { definitif: true });
  return corps;
}

/* ---------- passage ---------- */

function versionsLecture(source) {
  const entetes = entetesPour(source.type);
  const navigateur = entetes === ENTETES_XML ? '' : AGENT_CHROME;
  return {
    profil: flux.empreinte([navigateur, AGENT, entetes['accept-language'] || '', entetes.accept].join('\n')),
    lecteur: flux.empreinte(JSON.stringify([source.type, source.champs, source.ordreDate]))
  };
}

function formatIllisible(source) {
  if (source.etapeErreur) return source.etapeErreur === 'analyse';
  return /^(?:aucun élément lisible dans le flux$|liste « .* absente du JSON$|Unexpected (?:token|end))/.test(source.erreur || '');
}

async function enParallele(liste, n, travail) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, liste.length) }, async () => {
      while (i < liste.length) {
        const x = liste[i++];
        await travail(x);
      }
    })
  );
}

async function principal() {
  let versionTLS;
  if (typeof tls.setDefaultCACertificates === 'function') {
    // Certains serveurs omettent leurs intermédiaires. La validation du certificat et du nom d'hôte reste active.
    const pem = fs.readFileSync(path.join(racine, 'data', 'flux', 'intermediaires-tls.pem'), 'utf8');
    const intermediaires = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
    tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...intermediaires]);
    versionTLS = flux.empreinte(intermediaires.join('\n'));
  }
  const config = lire(path.join(racine, 'data', 'flux', 'sources.json'));
  if (!config) throw new Error('data/flux/sources.json absent');
  // Chaînes publiques : lues par outils/videos.js, sans demande de plus ici.
  const textesTelegram = lire(path.join(dossierEtat, 'telegram.json'), {});
  // Mention obligatoire « agent étranger » des médias russes : elle ne parle pas d'espionnage.
  const sansMention = (s) => s.replace(/(?:18\+ ?)?НАСТОЯЩИЙ МАТЕРИАЛ[^.]*?(?:АГЕНТА?|АГЕНТОМ)[^а-яё]*?(?:18\+|[.!]|(?=[А-ЯЁ][а-яё]))/g, ' ').replace(/ +/g, ' ').trim();
  const FAMILLE_POLICE = /police|polizei|polizia|parquet|procur|tribunal|MVD|enqu[eê]te|huissier|gendarm/i;
  for (const c of lire(path.join(racine, 'data', 'flux', 'chaines.json'), [])) {
    if (!['officiel', 'media'].includes(c.nature)) continue;
    config.sources.push({ id: 'tg-' + c.chaine.toLowerCase(), nom: c.nom + ' (Telegram)', famille: FAMILLE_POLICE.test(c.nom) ? 'police' : 'agence', pays: c.pays, region: null, type: 'telegram', chaine: c.chaine, url: 'https://t.me/s/' + c.chaine, minutes: 30, media: c.nature === 'media' || undefined });
  }
  const regles = flux.compilerRegles({ ...lire(path.join(racine, 'data', 'flux', 'regles.json')), paires: lire(path.join(racine, 'data', 'flux', 'paires.json')) });
  const etat = lire(path.join(dossierEtat, 'etat.json'), { sources: {}, vus: {}, attente: [], parJour: {} });
  const nouveauxIntermediaires = versionTLS && etat.versionTLS !== versionTLS;
  if (etat.robotsCache?.agent === AGENT) {
    for (const [origine, entree] of Object.entries(etat.robotsCache.sites || {})) {
      if (entree?.expiration > Date.now() && Array.isArray(entree.regles)) cacheRobots.set(origine, entree);
    }
  }
  for (const [origine, reprise] of Object.entries(etat.pausesHTTP || {})) {
    if (reprise > Date.now()) pausesHTTP.set(origine, reprise);
  }
  const base = lire(path.join(dossierEtat, 'signaux.json'), { signaux: [] });
  // Anciens signaux retenus sur de simples mots du texte, avant le resserrement des règles.
  base.signaux = base.signaux.filter((s) => !s.lien.includes('//example.')).filter((s) => s.regles === 2 || s.raisons.some((r) => r.ou === 'titre' && r.points > 0));
  const signaux = new Map(base.signaux.map((s) => [s.id, s]));
  const actives = new Map(config.sources.filter((s) => s.actif !== false && (!seulesIds || seulesIds.has(s.id)) && (!hotes || hotes.test(new URL(s.url).host))).map((s) => [s.id, s]));

  const jour = maintenant.slice(0, 10);
  // Le tri a changé : les publications des trois derniers jours sont réexaminées avec les nouvelles règles.
  const versionRegles = flux.empreinte(fs.readFileSync(path.join(racine, 'data', 'flux', 'regles.json'), 'utf8') + fs.readFileSync(path.join(racine, 'data', 'flux', 'paires.json'), 'utf8'));
  const reexamen = etat.versionRegles !== versionRegles;
  if (reexamen) {
    const depuis3 = jours(3);
    let n = 0;
    for (const [k, v] of Object.entries(etat.vus)) if (v >= depuis3 && !signaux.has(k)) { delete etat.vus[k]; n++; }
    for (const e of Object.values(etat.sources)) { delete e.etag; delete e.modifie; }
    etat.versionRegles = versionRegles;
    console.log(`Nouvelles règles : ${n} publications récentes réexaminées.`);
  }
  const compte = (etat.parJour[jour] = etat.parJour[jour] || { examines: 0, retenus: 0, ecartes: 0, proteges: 0, textesLus: 0 });
  const eSource = (id) => (etat.sources[id] = etat.sources[id] || { examines: 0, retenus: 0, echecs: 0, n: 0, df: {} });

  // 1. Relevé des flux dus.
  const dues = [...actives.values()].filter((s) => {
    if (seule && s.id !== seule) return false;
    if (s.type !== 'telegram' && repriseHTTP(s.url)) return false;
    const e = eSource(s.id);
    if (e.adresse && e.adresse !== s.url) return true;
    if (e.reprise) return Date.now() >= Date.parse(e.reprise);
    if (nouveauxIntermediaires && e.erreur === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') return true;
    const analyseEchouee = formatIllisible(e);
    if (analyseEchouee || e.statutErreur === 406) {
      const { profil, lecteur } = versionsLecture(s);
      if (e.profil !== profil || (analyseEchouee && e.lecteur !== lecteur)) return true;
    }
    if (seule || (!e.adresse && e.erreur === 'HTTP 403')) return true;
    const minutes = (s.minutes || 15) * Math.min(8, 1 + (e.echecs || 0));
    return !e.essai || Date.now() - Date.parse(e.essai) > (minutes - 5) * 60000;
  });
  const enAttente = new Map(etat.attente.map((x) => [x.id, x]));
  let nouveaux = 0;
  await enParallele(dues, 24, async (s) => {
    const e = eSource(s.id);
    if (e.adresse !== s.url) {
      if (e.adresse) e.echecs = 0;
      e.adresse = s.url;
      for (const cle of ['etag', 'modifie', 'reprise', 'statutErreur', 'etapeErreur', 'defiErreur']) delete e[cle];
    }
    const essai = new Date().toISOString();
    let etape = 'robots.txt';
    try {
      const reussi = () => {
        e.essai = e.succes = essai;
        e.echecs = 0;
        for (const cle of ['erreur', 'statutErreur', 'etapeErreur', 'defiErreur', 'reprise']) delete e[cle];
      };
      if (s.type === 'telegram') {
        etape = 'telegram';
        e.essai = essai;
        const l = textesTelegram[s.chaine];
        if (!l) return;
        reussi();
        for (const x of l) {
          const id = flux.empreinte(x.lien);
          if (etat.vus[id] || x.date < new Date(Date.now() - 4 * 864e5).toISOString()) continue;
          etat.vus[id] = jour;
          nouveaux++;
          enAttente.set(id, { id, source: s.id, titre: sansMention(x.texte).slice(0, 220), lien: x.lien, date: x.date, resume: '', texte: sansMention(x.texte), vu: e.essai, essais: 0 });
        }
        e.dernier = l.map((x) => x.date).sort().pop() || e.dernier;
        return;
      }
      if (!(await autorise(s.url))) throw new Error('robots.txt interdit ce flux');
      etape = 'flux';
      const { profil, lecteur } = versionsLecture(s);
      if (e.profil !== profil || (e.lecteur !== lecteur && (e.lecteur || formatIllisible(e)))) {
        delete e.etag;
        delete e.modifie;
      }
      e.profil = profil;
      e.lecteur = lecteur;
      const entetes = {};
      if (e.etag) entetes['if-none-match'] = e.etag;
      if (e.modifie) entetes['if-modified-since'] = e.modifie;
      const r = await parSite(new URL(s.url).host, () => obtenir(s.url, { entetes, format: s.type, max: 2.5e7, delai: 40000 }));
      // Première lecture d'une source : seulement les quatre derniers jours, pour ne pas noyer les nouveautés.
      const premiere = !e.succes && !e.essaiAvant;
      if (r.statut === 304) return reussi();
      etape = 'analyse';
      const elements = flux.lireFlux(r.texte, { ...s, url: r.url || s.url });
      if (!elements.length) throw new Error('aucun élément lisible dans le flux');
      etape = 'traitement';
      e.essaiAvant = true;
      reussi();
      e.etag = r.etag || undefined;
      e.modifie = r.modifie || undefined;
      e.elements = elements.length;
      e.dernier = elements.map((x) => x.date).filter((d) => d && d <= maintenant).sort().pop() || e.dernier;
      for (const x of elements) {
        const id = flux.empreinte(x.lien);
        if (etat.vus[id]) {
          etat.vus[id] = jour;
          continue;
        }
        etat.vus[id] = jour;
        if (x.date && x.date.slice(0, 10) < (premiere || reexamen ? jours(3) : DEPUIS)) continue;
        if ((premiere || reexamen) && !x.date) continue;
        // Une date future (faute de frappe, échéance) ne doit pas rester en tête de liste.
        const date = x.date && Date.parse(x.date) < Date.now() + 36e5 * 26 ? x.date : null;
        nouveaux++;
        enAttente.set(id, { id, source: s.id, titre: x.titre.slice(0, 400), lien: x.lien, date, resume: x.resume.slice(0, 6000), texte: x.texte.slice(0, 20000), agence: x.agence, vu: e.essai, essais: 0 });
      }
    } catch (err) {
      if (err.enPause) return;
      e.essai = essai;
      e.echecs = (e.echecs || 0) + 1;
      e.erreur = String(err.message).slice(0, 160);
      e.statutErreur = err.statut;
      e.etapeErreur = etape;
      e.defiErreur = err.defi || undefined;
      delete e.reprise;
      if (err.reprise || [401, 403, 429, 451].includes(err.statut)) {
        const heures = Math.min(24, 2 ** Math.min(e.echecs - 1, 6) / 2);
        const pause = Math.max(heures * 60, s.minutes || 15) * 60000;
        e.reprise = new Date(Math.max(Date.now() + pause, err.reprise || 0)).toISOString();
      }
    }
  });

  // 2. Examen de chaque publication, texte complet compris.
  const budgetPages = { pages: 0, fin: Date.now() + LIMITE_MS };
  const reste = [];
  const ordre = [...enAttente.values()].sort((a, b) => a.essais - b.essais || String(b.date || b.vu).localeCompare(String(a.date || a.vu)));
  await enParallele(ordre, 30, async (x) => {
    const s = actives.get(x.source);
    if (!s) return;
    const e = eSource(s.id);
    const police = s.famille !== 'agence';
    // Résumé du jour : son titre ne dit rien, on note son début à la place.
    const resume = /essentiel en|en bref|daily brief|overnight brief|morning brief|главное за|головне за|главное к|головне на|ملخص|أبرز|הבוקר|gunun ozet|günün özet|kurz gemeldet|das wichtigste/i.test(x.titre);
    const element = { ...x, titre: resume ? x.titre + ' ' + String(x.resume || x.texte || '').slice(0, 400) : x.titre, poids: s.poids || 0, viePrivee: police, strict: !s.media };
    const ignorer = (mot) => e.n >= 15 && (e.df[mot] || 0) / e.n > 0.4;
    let res = flux.noter(element, regles, { ignorer });
    let lu = Boolean(s.texteComplet && x.texte.length + x.resume.length > 400) || x.texte.length > 1500 || s.type === 'telegram';
    let motif = null;
    // Média : si ni le titre ni le résumé ne contiennent un mot surveillé, la page n'est pas ouverte. Les institutions sont toujours lues.
    // Page ouverte seulement si elle peut changer la décision : communiqué de police au titre vague.
    const inutile = (s.media || !police) && !res.raisons.length;
    // Média dont le titre suffit déjà : retenu tout de suite, sans attendre l'ouverture de la page.
    if (res.note >= (s.media ? 6 : 4.5) && res.niveau !== 'jamais') lu = true;
    if (res.niveau !== 'jamais' && !lu && !inutile) {
      try {
        element.page = await lirePage(x.lien, budgetPages);
        lu = true;
        res = flux.noter(element, regles, { ignorer });
      } catch (err) {
        if (err.budget || err.enPause) {
          reste.push(x);
          return;
        }
        x.essais++;
        motif = String(err.message).slice(0, 120);
        if (!err.definitif && x.essais < ESSAIS_PAGE) {
          x.motif = motif;
          reste.push(x);
          return;
        }
      }
    }
    if (lu) {
      compte.textesLus++;
      e.n++;
      for (const m of res.mots || []) e.df[m] = (e.df[m] || 0) + 1;
    }
    // Pays en guerre : sans mot fort dans le titre, ce serait le bilan quotidien des frappes.
    if (['ukraine', 'russie'].includes(s.pays) && ['examiner', 'prioritaire'].includes(res.niveau) && !res.raisons.some((y) => y.ou === 'titre' && y.points >= 6)) res.niveau = 'ecarte';
    // sansUrgence : une frappe de plus, sans autre sujet, ne fait pas sonner le téléphone.
    const grave = /cease|cessez|truce|peace agreement|accord de paix|declar|nuclea|invasion|martial|mobili|огня|вогню/;
    if (res.niveau === 'prioritaire' && res.themes.length && res.themes.every((y) => ['guerre', 'militaire', 'sabotage'].includes(y)) && res.themes.includes('guerre') && !res.raisons.some((y) => y.ou === 'titre' && grave.test(y.mot))) res.niveau = 'examiner';
    // Un média ou une ONG raconte le monde entier : à lire, mais sans faire sonner le téléphone.
    if ((s.media || s.type === 'telegram') && res.niveau === 'prioritaire') res.niveau = 'examiner';
    if (s.media && res.note < 6) res.niveau = res.niveau === 'jamais' ? 'jamais' : 'ecarte';
    compte.examines++;
    e.examines++;
    if (res.niveau === 'jamais') compte.proteges++;
    else if (res.niveau === 'ecarte') compte.ecartes++;
    else {
      compte.retenus++;
      e.retenus++;
      signaux.set(x.id, {
        id: x.id, source: s.id, service: s.nom, famille: s.famille || 'police', pays: s.pays, region: s.region || null,
        regles: 2, titre: x.titre, lien: x.lien, agence: x.agence || undefined, date: x.date || x.vu, dateConnue: Boolean(x.date), vu: x.vu,
        note: res.note, niveau: res.niveau, themes: res.themes, etats: res.etats.map((y) => y.id), raisons: res.raisons,
        extrait: String(element.page || x.texte || x.resume || '').slice(0, 1800), texteLu: lu, motifNonLu: lu ? undefined : motif || undefined
      });
    }
  });
  // Image d'aperçu de chaque rapport : les nouveaux, puis les récents qui n'en ont pas encore.
  const imageVoulue = new Date(Date.now() - 14 * 864e5).toISOString();
  await enParallele([...signaux.values()].filter((x) => x.image === undefined && x.date > imageVoulue && !imagesLues.has(x.lien) && !x.lien.startsWith('https://t.me/')).slice(0, 60), 8, async (x) => {
    try {
      await lirePage(x.lien, budgetPages);
    } catch (err) {
      if (!err.budget && !err.enPause && !(err.reprise > Date.now())) x.image = imagesLues.get(x.lien) || '';
    }
  });
  const imagesPrises = new Map();
  for (const x of signaux.values()) {
    if (x.image === undefined && imagesLues.has(x.lien)) x.image = imagesLues.get(x.lien);
    if (x.image) imagesPrises.set(x.image, (imagesPrises.get(x.image) || 0) + 1);
  }
  // La même image sur plusieurs rapports est l'habillage du site.
  for (const x of signaux.values()) if (x.image && imagesPrises.get(x.image) > 1) x.image = '';

  // Vidéos des pages officielles : les nouvelles pages, puis peu à peu les rapports récents déjà gardés.
  const limiteVideo = new Date(Date.now() - 14 * 864e5).toISOString();
  const aVoir = [...signaux.values()].filter((x) => x.videoCherchee !== 1 && !videosLues.has(x.lien) && !x.lien.startsWith('https://t.me/') && x.date > limiteVideo && actives.has(x.source) && !actives.get(x.source).media).slice(0, 40);
  await enParallele(aVoir, 6, async (x) => {
    try {
      await lirePage(x.lien, budgetPages);
    } catch (err) {
      if (err.budget || err.enPause || err.reprise > Date.now()) return;
    }
    x.videoCherchee = 1;
  });
  const fichierVideos = path.join(dossierEtat, 'videos-officielles.json');
  const avant = lire(fichierVideos, { videos: [], vues: {} });
  const parUrl = new Map(avant.videos.map((v) => [v.url, v]));
  const origine = new Map([...ordre.map((x) => [x.lien, x]), ...[...signaux.values()].map((x) => [x.lien, x])]);
  const FILME = /video|vidéo|footage|bodycam|body.?cam|dashcam|drone|explos|intercept|poursuite|chase|hearing|audition|témoign|testif|arrest|raid|navire|ship|vessel|aircraft|avion|helico|hélico|missile|sous.?marin|submarin|incendie|fire|attaque|attack|saisi|seiz|überwach|filmat|видео|відео|فيديو|וידאו/i;
  for (const [lien, l] of videosLues) {
    const x = origine.get(lien);
    const s = x && actives.get(x.source);
    if (!s || s.media || (x.date && x.date < limiteVideo)) continue;
    const garde = signaux.get(x.id);
    const note = garde ? garde.note : flux.noter({ titre: x.titre, resume: x.resume || '', texte: '', viePrivee: s.famille !== 'agence' }, regles);
    if (!garde && (note.niveau === 'jamais' || (note.note < 2.5 && !FILME.test(x.titre)))) continue;
    for (const v of l) {
      // La même vidéo sur plusieurs pages est un habillage du site.
      const pages2 = (avant.vues[v.url] = [...new Set([...(avant.vues[v.url] || []), lien])].slice(0, 3));
      if (pages2.length > 1) {
        parUrl.delete(v.url);
        continue;
      }
      const n = garde ? garde.note : note.note;
      parUrl.set(v.url, { ...v, id: 'p:' + flux.empreinte(v.url), lien, titre: x.titre, date: x.date || x.vu, source: s.id, nom: s.nom, pays: s.pays, points: Math.round(Math.min(30, n * 3) + (FILME.test(x.titre) ? 15 : 0) + 20) });
    }
  }
  const listeVideos = [...parUrl.values()].filter((v) => v.date > limiteVideo && actives.has(v.source) && !actives.get(v.source).media).sort((a, b) => b.points - a.points).slice(0, 200);
  const gardees = Object.entries(avant.vues).slice(-4000);
  ecrire(fichierVideos, { genere: maintenant, videos: listeVideos, vues: Object.fromEntries(gardees) }, true);
  console.log(`${listeVideos.length} vidéos officielles.`);

  etat.attente = reste.slice(0, 15000);

  // Rapports retenus avant l'ajout de l'extrait : on le complète peu à peu.
  let complements = 0;
  await enParallele([...signaux.values()].filter((x) => x.extrait == null && !x.lien.startsWith('https://t.me/') && (x.essaisExtrait || 0) < 3).slice(0, 60), 6, async (x) => {
    try {
      x.extrait = (await lirePage(x.lien, budgetPages)).slice(0, 1800);
      complements++;
    } catch (err) {
      if (err.budget || err.enPause || err.reprise > Date.now()) return;
      x.essaisExtrait = (x.essaisExtrait || 0) + 1;
    }
  });
  if (complements) console.log(complements + ' extraits complétés');

  // 3. Recoupement avec le registre, ménage, écriture.
  const duRegistre = new Map();
  const dossierEv = path.join(racine, 'data', 'evenements');
  for (const f of fs.readdirSync(dossierEv).filter((n) => /^\d{4}\.json$/.test(n))) {
    const j = lire(path.join(dossierEv, f));
    for (const ev of j.evenements || j) for (const so of ev.sources || []) duRegistre.set(flux.lienAbsolu(so.url, 'https://x.invalid'), ev.id);
  }
  // Rapports lus par les points de lecture des pays : une source ne peut y parler que pour son pays.
  const dossierPoints = path.join(dossierEtat, 'points');
  const lusAilleurs = new Map();
  for (const f of fs.existsSync(dossierPoints) ? fs.readdirSync(dossierPoints).filter((n) => /^[a-z-]+\.json$/.test(n)) : []) {
    try {
      const j = lire(path.join(dossierPoints, f));
      const ici = (id) => actives.has(id) && actives.get(id).pays === f.slice(0, -5);
      for (const s of j.sources || []) if (ici(s.id) && s.succes) lusAilleurs.set(s.id, s);
      for (const x of j.signaux || []) if (ici(x.source) && /^https?:/.test(x.lien) && x.id === flux.empreinte(x.lien) && !signaux.has(x.id)) signaux.set(x.id, x);
    } catch {
      console.log('point illisible : ' + f);
    }
  }
  const garde = jours(GARDE_JOURS);
  // Fichier public léger : rapports officiels 30 jours, rapports de médias et Telegram 48 heures, extraits courts.
  const gardeMedia = new Date(Date.now() - 48 * 36e5).toISOString();
  const liste = [...signaux.values()].filter((x) => (actives.get(x.source) && (actives.get(x.source).media || actives.get(x.source).type === 'telegram') ? x.date >= gardeMedia : x.date.slice(0, 10) >= jours(30)) && actives.has(x.source));
  for (const x of liste) if (x.extrait && x.extrait.length > 400) x.extrait = x.extrait.slice(0, 400);
  for (const x of liste) { x.raisons = (x.raisons || []).slice(0, 3); delete x.motifNonLu; }
  for (const x of liste) {
    const ev = duRegistre.get(x.lien);
    if (ev) x.registre = ev;
    else delete x.registre;
  }
  liste.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.note - a.note));
  const vieux = jours(GARDE_VUS_JOURS);
  for (const [k, v] of Object.entries(etat.vus)) if (v < vieux) delete etat.vus[k];
  for (const k of Object.keys(etat.parJour).sort().slice(0, -60)) delete etat.parJour[k];
  for (const k of Object.keys(etat.sources)) if (!actives.has(k)) delete etat.sources[k];

  const sante = [...actives.values()].map((s) => {
    const e = eSource(s.id);
    const la = e.erreur && lusAilleurs.get(s.id);
    return { id: s.id, point: la ? la.succes : undefined, nom: s.nom, pays: s.pays, region: s.region || null, famille: s.famille || 'police', media: s.media || undefined, succes: e.succes || null, erreur: e.erreur || null, statutErreur: e.statutErreur, etapeErreur: e.etapeErreur, defiErreur: e.defiErreur, reprise: e.reprise, dernier: e.dernier || null, examines: e.examines, retenus: e.retenus };
  });
  const depuis7 = jours(7);
  const somme = { examines: 0, retenus: 0, ecartes: 0, proteges: 0, textesLus: 0 };
  for (const [k, v] of Object.entries(etat.parJour)) if (k > depuis7) for (const c of Object.keys(somme)) somme[c] += v[c] || 0;
  etat.pausesHTTP = Object.fromEntries([...pausesHTTP].filter(([, reprise]) => reprise > Date.now()));
  etat.robotsCache = sauvegardeRobots();
  if (versionTLS) etat.versionTLS = versionTLS;
  ecrire(path.join(dossierEtat, 'etat.json'), etat, true);
  const releve = {
    genere: maintenant, seuils: regles.seuils, depuis: DEPUIS,
    themes: regles.themes.map((t) => ({ id: t.id, nom: t.nom })), etats: regles.etats.map((x) => ({ id: x.id, nom: x.nom })),
    sept: somme, enAttente: etat.attente.length, sources: sante, signaux: liste
  };
  ecrire(path.join(dossierEtat, 'signaux.json'), releve, true);
  ecrire(path.join(dossierEtat, 'actualites.json'), publicationsActualites(releve), true);

  const ko = sante.filter((s) => s.erreur);
  console.log(`${dues.length} flux relevés, ${nouveaux} nouveautés, ${budgetPages.pages} pages ouvertes, ${liste.length} signaux (${liste.filter((x) => x.niveau === 'prioritaire').length} prioritaires), ${etat.attente.length} en attente, ${ko.length} flux en erreur, ${Math.round((Date.now() - debut) / 1000)} s.`);
  for (const s of ko) console.log(`  erreur ${s.id} : ${s.erreur}`);
  // Panne générale (réseau, réglage) : le passage doit échouer bruyamment, pas publier du vide.
  if (dues.length >= 5 && dues.every((s) => eSource(s.id).erreur)) process.exitCode = 2;
}

if (require.main === module) {
  principal().catch((err) => {
    console.error(err.stack || err.message);
    process.exit(1);
  });
}

module.exports = { reglesRobots };
