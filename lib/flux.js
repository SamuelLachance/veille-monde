'use strict';
/*
 * Lecture et triage des publications officielles (police, agences publiques).
 * Fonctions pures, sans dépendance et sans IA : l'analyse d'un flux, l'extraction du
 * texte d'une page et le calcul d'une note expliquée (quels mots ont compté, et où).
 */

const crypto = require('crypto');

/* ---------- texte ---------- */

const ENTITES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘',
  ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë',
  agrave: 'à', acirc: 'â', ccedil: 'ç', icirc: 'î', iuml: 'ï', ocirc: 'ô', ugrave: 'ù', ucirc: 'û', oelig: 'œ',
  Eacute: 'É', Egrave: 'È', Agrave: 'À', Ccedil: 'Ç', deg: '°', euro: '€', copy: '©', reg: '®', bull: '•'
};

function decoderEntites(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (tout, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    }
    return ENTITES[code] != null ? ENTITES[code] : tout;
  });
}

function enTexte(html) {
  // Deux passes : beaucoup de flux contiennent du HTML lui-même échappé.
  let s = decoderEntites(String(html == null ? '' : html));
  s = s.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ');
  return decoderEntites(s).replace(/\s+/g, ' ').trim();
}

/** Minuscules, sans accents, ponctuation ramenée à des espaces : forme comparée aux règles. */
function simplifier(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[łŁ]/g, 'l')
    .replace(/[øØ]/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .replace(/ı/g, 'i')
    .replace(/đ/g, 'd')
    .replace(/[\u0591-\u05c7\u0610-\u061a\u0640\u064b-\u065f\u0670]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    // Persan : mêmes lettres que l’arabe sous une autre forme.
    .replace(/[\u06cc\u06d2]/g, '\u064a')
    .replace(/\u06a9/g, '\u0643')
    .replace(/\u200c/g, ' ')
    .replace(/\u0649/g, '\u064a')
    .replace(/\u0629/g, '\u0647')
    .replace(/[^a-z0-9\u0400-\u04ff\u05d0-\u05ea\u0620-\u064a\u066e-\u06d3]+/g, ' ')
    .trim();
}

/** Corps principal d'une page : sans menus, en-têtes ni pieds de page. */
function corpsDePage(html) {
  let s = String(html || '');
  s = s.replace(/<(script|style|noscript|svg|template|nav|header|footer|aside|form)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const article = /<article\b[^>]*>([\s\S]*?)<\/article\s*>/i.exec(s);
  const main = /<main\b[^>]*>([\s\S]*)<\/main\s*>/i.exec(s);
  const choix = article && enTexte(article[1]).length > 400 ? article[1] : main && enTexte(main[1]).length > 200 ? main[1] : s;
  return enTexte(choix).slice(0, 60000);
}

/* ---------- dates ---------- */

const MOIS = {
  janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12
};

function dateIso(an, mois, jour) {
  const d = new Date(Date.UTC(an, mois - 1, jour));
  if (an < 2000 || an > 2100 || d.getUTCMonth() !== mois - 1 || d.getUTCDate() !== jour) return null;
  return d.toISOString();
}

/** Date lue dans un flux ou une page → ISO complet, ou null. `ordre` : 'jm' (3/12) ou 'mj' (12/3). */
function lireDate(v, ordre = 'jm') {
  if (v == null || v === '') return null;
  if (typeof v === 'number' || /^\d{10}(\d{3})?$/.test(String(v))) {
    const n = Number(v);
    const d = new Date(n < 1e12 ? n * 1000 : n);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const s = enTexte(v);
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) return dateIso(+m[1], +m[2], +m[3]);
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) {
    const d = new Date(s.replace(' ', 'T').replace(/\s+/g, ''));
    if (!Number.isNaN(d.getTime())) return d.toISOString();
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return dateIso(+m[1], +m[2], +m[3]);
  }
  if (/^[A-Za-z]{3},?\s+\d{1,2}\s+[A-Za-z]{3}/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const t = simplifier(s);
  if ((m = /\b(\d{1,2})(?:er)? ([a-z]+) (\d{4})\b/.exec(t)) && MOIS[m[2]]) return dateIso(+m[3], MOIS[m[2]], +m[1]);
  if ((m = /\b([a-z]+) (\d{1,2})(?:st|nd|rd|th)? (\d{4})\b/.exec(t)) && MOIS[m[1]]) return dateIso(+m[3], MOIS[m[1]], +m[2]);
  if ((m = /\b(\d{4}) (\d{2}) (\d{2})\b/.exec(t))) return dateIso(+m[1], +m[2], +m[3]);
  if ((m = /\b(\d{1,2}) (\d{1,2}) (\d{4})\b/.exec(t))) return ordre === 'mj' ? dateIso(+m[3], +m[1], +m[2]) : dateIso(+m[3], +m[2], +m[1]);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100 ? null : d.toISOString();
}

/* ---------- lecture des flux ---------- */

function balise(xml, noms) {
  for (const nom of noms) {
    const m = new RegExp(`<${nom}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${nom}\\s*>`, 'i').exec(xml);
    if (m) return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
  }
  return '';
}

function lienAbsolu(lien, base) {
  try {
    const u = new URL(decoderEntites(String(lien || '').trim()), base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    for (const p of [...u.searchParams.keys()]) if (/^utm_|^fbclid$|^gclid$/i.test(p)) u.searchParams.delete(p);
    return u.href;
  } catch {
    return null;
  }
}

function lireXml(xml, source) {
  const sortie = [];
  const blocs = String(xml).match(/<(item|entry)\b[\s\S]*?<\/\1\s*>/gi) || [];
  for (const b of blocs) {
    let lien = enTexte(balise(b, ['link']));
    if (!/^https?:|^\//i.test(lien)) {
      const liens = [...b.matchAll(/<link\b([^>]*)\/?>/gi)].map((m) => m[1]);
      const pref = liens.find((a) => /rel=["']alternate["']/i.test(a)) || liens.find((a) => !/rel=/i.test(a)) || liens[0] || '';
      const h = /href=["']([^"']+)["']/i.exec(pref);
      lien = h ? h[1] : enTexte(balise(b, ['guid', 'id']));
    }
    sortie.push({
      titre: enTexte(balise(b, ['title'])),
      lien: lienAbsolu(lien, source.url),
      date: lireDate(balise(b, ['pubDate', 'published', 'dc:date', 'date', 'updated', 'a10:updated']), source.ordreDate),
      resume: enTexte(balise(b, ['description', 'summary'])),
      texte: enTexte(balise(b, ['content:encoded', 'content'])),
      agence: enTexte(balise(b, ['dc:creator', 'author', 'dc:publisher'])).slice(0, 160)
    });
  }
  return sortie;
}

function chemin(objet, c) {
  if (!c) return undefined;
  let v = objet;
  for (const p of String(c).split('.')) {
    if (v == null) return undefined;
    v = v[p];
  }
  return v;
}

function aplatir(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(aplatir).filter(Boolean).join(', ');
  if (typeof v === 'object') return aplatir(v.name || v.nom || v.title || v.raw_name || v.value || '');
  return String(v);
}

function lireJson(brut, source) {
  const c = source.champs || {};
  const racine = JSON.parse(brut);
  const liste = c.liste ? chemin(racine, c.liste) : racine;
  if (!Array.isArray(liste)) throw new Error(`liste « ${c.liste || 'racine'} » absente du JSON`);
  return liste.map((x) => {
    const lien = aplatir(chemin(x, c.lien));
    const date = aplatir(chemin(x, c.date));
    const dateSansFuseau = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(date);
    return {
      titre: enTexte(aplatir(chemin(x, c.titre))),
      lien: lienAbsolu(c.modeleLien ? c.modeleLien.replace('{}', encodeURIComponent(lien)) : lien, source.url),
      date: lireDate(c.dateUTC && dateSansFuseau ? date + 'Z' : date, source.ordreDate),
      resume: enTexte(aplatir(chemin(x, c.resume))),
      texte: enTexte(aplatir(chemin(x, c.texte))),
      agence: enTexte(aplatir(chemin(x, c.agence))).slice(0, 160)
    };
  });
}

/* Page de liste : « bloc » délimite chaque élément, les autres expressions y cherchent un groupe. */
function lireHtml(html, source) {
  const c = source.champs || {};
  const sortie = [];
  const groupe = (motif, s) => {
    if (!motif) return '';
    const m = new RegExp(motif, 'i').exec(s);
    return m ? m[1] || '' : '';
  };
  for (const m of String(html).matchAll(new RegExp(c.bloc, 'gi'))) {
    const b = m[0];
    sortie.push({
      titre: enTexte(groupe(c.titre, b)),
      lien: lienAbsolu(groupe(c.lien, b), source.url),
      date: lireDate(groupe(c.date, b), source.ordreDate),
      resume: enTexte(groupe(c.resume, b)),
      texte: '',
      agence: enTexte(groupe(c.agence, b)).slice(0, 160)
    });
  }
  return sortie;
}

function lireSitemap(xml, source) {
  const filtre = source.champs && source.champs.filtre ? new RegExp(source.champs.filtre, 'i') : null;
  const sortie = [];
  for (const b of String(xml).match(/<url\b[\s\S]*?<\/url\s*>/gi) || []) {
    const lien = lienAbsolu(enTexte(balise(b, ['loc'])), source.url);
    if (!lien || (filtre && !filtre.test(lien))) continue;
    const dernier = decodeURIComponentSur(new URL(lien).pathname.replace(/\/+$/, '').split('/').pop() || '');
    sortie.push({
      titre: enTexte(balise(b, ['news:title'])) || dernier.replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' ').trim(),
      lien,
      date: lireDate(balise(b, ['news:publication_date', 'lastmod'])),
      resume: '',
      texte: '',
      agence: ''
    });
  }
  return sortie;
}

function decodeURIComponentSur(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Éléments d'un flux : seuls ceux qui ont un titre et un lien http(s) sont gardés. */
function lireFlux(brut, source) {
  const lecteur = { rss: lireXml, atom: lireXml, json: lireJson, html: lireHtml, sitemap: lireSitemap, ...require('./flux-auto')({ enTexte, lienAbsolu, lireDate, aplatir }) }[source.type];
  if (!lecteur) throw new Error(`type de flux inconnu : ${source.type}`);
  const vus = new Set();
  return lecteur(brut, source).filter((x) => {
    if (!x.titre || !x.lien || vus.has(x.lien) || /^https?:..(www[.])?example[.]/.test(x.lien)) return false;
    vus.add(x.lien);
    return true;
  });
}

const empreinte = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);

/* ---------- triage ---------- */

/* Dans une règle, « * » en fin de mot accepte toute terminaison; « … » saute jusqu'à six mots. */
function compilerMotif(motif) {
  const mots = String(motif)
    .split(/\s+/)
    .map((mot) => {
      if (mot === '…') return '(?:[a-z0-9\\u0400-\\u04ff\\u05d0-\\u05ea\\u0620-\\u064a\\u066e-\\u06d3]+ ){0,6}?';
      const etoile = mot.endsWith('*');
      const base = simplifier(etoile ? mot.slice(0, -1) : mot).replace(/ /g, ' ');
      // En arabe et en hébreu, l’article et les petits mots se collent devant.
      const avant = /^[\u0620-\u06d3]/.test(base) ? '[\\u0648\\u0641]?[\\u0628\\u0644\\u0643]?(?:\\u0627?\\u0644)?' : /^[\u05d0-\u05ea]/.test(base) ? '[\\u05d4\\u05d5\\u05d1\\u05dc\\u05de\\u05e9\\u05db]{0,2}' : '';
      return avant + base + (etoile ? '[a-z0-9\\u0400-\\u04ff\\u05d0-\\u05ea\\u0620-\\u064a\\u066e-\\u06d3]*' : '') + ' ';
    })
    .join('');
  return new RegExp('(?:^| )' + mots.replace(/ $/, '') + '(?= |$)');
}

function compilerRegles(regles) {
  const listes = (o) => (o || []).map((m) => ({ motif: m, re: compilerMotif(m) }));
  return {
    seuils: regles.seuils,
    themes: regles.themes.map((t) => ({ id: t.id, nom: t.nom, fort: listes(t.fort), moyen: listes(t.moyen) })),
    etats: regles.etats.map((e) => ({ id: e.id, nom: e.nom, motifs: listes(e.motifs) })),
    paires: regles.paires ? { acteurs: listes(regles.paires.acteurs), faits: listes(regles.paires.faits), faibles: new Set(regles.paires.faibles || []) } : null,
    exclusions: listes(regles.exclusions),
    jamais: listes(regles.jamais)
  };
}

/**
 * Note expliquée d'une publication.
 *   options.ignorer(cle) : vrai si le mot est du remplissage habituel de cette source
 *   (présent dans la plupart de ses pages); il ne compte alors que dans le titre.
 */
function noter(element, regles, options = {}) {
  const titre = simplifier(element.titre);
  const corps = simplifier([element.resume, element.texte, element.page].filter(Boolean).join(' '));
  const tout = titre + ' ' + corps;
  const ignorer = options.ignorer || (() => false);

  // Protection de la vie privée (police et justice) : ces publications ne sont jamais conservées ni affichées.
  const interdit = element.viePrivee === false ? null : regles.jamais.find((m) => m.re.test(titre));
  if (interdit) return { note: 0, niveau: 'jamais', raisons: [], themes: [], etats: [], mots: [] };

  const raisons = [];
  const themes = new Set();
  const mots = [];
  let note = 0;
  let forts = 0;
  let fortsTexte = 0;
  let pointsTexte = 0;
  let dansUnTitre = false;
  let max0 = 0;
  for (const t of regles.themes) {
    let max = 0;
    for (const [force, liste] of [['fort', t.fort], ['moyen', t.moyen]]) {
      for (const m of liste) {
        const dansTitre = m.re.test(titre);
        const dansCorps = !dansTitre && m.re.test(corps);
        if (!dansTitre && !dansCorps) continue;
        if (dansCorps) mots.push(m.motif);
        if (dansCorps && ignorer(m.motif)) continue;
        const points = force === 'fort' ? (dansTitre ? 6 : 3) : dansTitre ? 2.5 : 1;
        if (force === 'fort') forts++;
        if (force === 'fort' && dansCorps) fortsTexte++;
        if (dansTitre) dansUnTitre = true;
        raisons.push({ theme: t.id, mot: m.motif, ou: dansTitre ? 'titre' : 'texte', points });
        themes.add(t.id);
        max = Math.max(max, points);
      }
    }
    if (max === 3 || max === 1) pointsTexte += max;
    else note += max;
    max0 = Math.max(max0, max);
  }
  // Un acteur et un fait dans le titre : gardé même sans mot de thème, dans toutes les langues.
  let paire = null;
  if (regles.paires && max0 < 6) {
    // Communiqué d'une institution : son propre nom (police, tribunal...) et les faits banals ne comptent pas.
    const strict = element.strict === true;
    const a = regles.paires.acteurs.find((m) => m.re.test(titre) && !(strict && /^(poli|polic|tribunal|court|juge|prokur|regering|government|gouvernement|president|parlament|parlement|senat|energ|reseau|network|interpol|europol|suspect|київ|kyiv|usine|train|port$|deput|депутат|посадов|правительств|губернатор|чиновник|sad|domstol|politi|mahkeme|savci|emniyet|schiff)/.test(m.motif)));
    const b = a && regles.paires.faits.find((m) => m.re.test(titre) && m.motif !== a.motif && !(strict && regles.paires.faibles.has(m.motif)));
    if (b) paire = a.motif + ' + ' + b.motif;
  }
  if (paire) {
    note = Math.max(note, 6);
    dansUnTitre = true;
    if (!themes.size) themes.add('controle');
    raisons.push({ theme: 'paire', mot: paire, ou: 'titre', points: 6 });
  }
  const etats = [];
  for (const e of regles.etats) {
    const dansTitre = e.motifs.find((m) => m.re.test(titre));
    const dansCorps = dansTitre ? null : e.motifs.find((m) => m.re.test(corps) && !ignorer(m.motif));
    for (const m of e.motifs) if (m.re.test(corps)) mots.push(m.motif);
    if (dansTitre || dansCorps) etats.push({ id: e.id, nom: e.nom, ou: dansTitre ? 'titre' : 'texte' });
  }
  // Un long texte contient toujours quelques mots : il ne peut pas tout décider à lui seul.
  note += Math.min(4, pointsTexte);
  // Un pays cité ne suffit jamais : il ne compte qu'avec un thème.
  if (themes.size && etats.length) note += etats.some((e) => e.ou === 'titre') ? 3 : 1.5;
  if (themes.size > 1) note += Math.min(2, (themes.size - 1) * 0.5);
  if (note > 0 && element.poids) note += Math.min(2, element.poids);

  const exclu = regles.exclusions.find((m) => m.re.test(titre));
  if (exclu && forts === 0) {
    note -= 4;
    raisons.push({ theme: 'exclusion', mot: exclu.motif, ou: 'titre', points: -4 });
  }
  if (!dansUnTitre) note = fortsTexte >= 2 && etats.length ? Math.min(note, 6) : 0;
  note = Math.max(0, Math.round(note * 10) / 10);
  const niveau = note >= regles.seuils.prioritaire ? 'prioritaire' : note >= regles.seuils.examiner ? 'examiner' : 'ecarte';
  raisons.sort((a, b) => b.points - a.points);
  return { note, niveau, raisons: raisons.slice(0, 8), themes: [...themes], etats, mots: [...new Set(mots)], longueur: tout.length };
}

module.exports = { enTexte, simplifier, corpsDePage, lireDate, lireFlux, empreinte, compilerRegles, noter, lienAbsolu };
