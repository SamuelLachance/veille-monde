'use strict';
/* Lecteurs automatiques : pages de liste et JSON dont le plan n'est pas décrit à la main. */

const MOTIF_DATE = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}(?:er)?\s+[A-Za-zéûÉ]{3,9}\.?\s+\d{4}|[A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}[/.]\d{1,2}[/.]\d{4})\b/g;

module.exports = function ({ enTexte, lienAbsolu, lireDate, aplatir }) {
  /* Chaque lien au texte assez long, avec la date écrite dans son voisinage. */
  function lireLiens(html, source) {
    const s = String(html).replace(/<(script|style|noscript|svg|nav|footer)\b[\s\S]*?<\/\1\s*>/gi, ' ');
    const liens = [];
    for (const m of s.matchAll(/<a\b[^>]*?href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)) {
      const titre = enTexte(m[2]);
      const lien = lienAbsolu(m[1], source.url);
      if (titre.length < 18 || titre.length > 400 || !lien) continue;
      // Date écrite dans l'adresse de l'article (/2026/12/04/ ou /04/12/2026/).
      const u = /\/(\d{4})\/(\d{1,2})\/(\d{1,2})\/|\/(\d{1,2})\/(\d{1,2})\/(\d{4})\//.exec(lien);
      const dateLien = u ? lireDate(u[1] ? `${u[1]}-${u[2].padStart(2, '0')}-${u[3].padStart(2, '0')}` : `${u[4]}/${u[5]}/${u[6]}`, source.ordreDate) : null;
      liens.push({ titre, lien, debut: m.index, fin: m.index + m[0].length, interne: m[0], dateLien });
    }
    const dates = (bout) => {
      const t = bout.replace(/<time[^>]*datetime=["']([^"']+)["'][^>]*>/gi, ' $1 ').replace(/<[^>]*>/g, ' ');
      return (enTexte(t).replace(/(\d{4}-\d{2}-\d{2})T/g, '$1 ').match(MOTIF_DATE) || []).map((d) => lireDate(d, source.ordreDate)).filter(Boolean);
    };
    let avant = 0;
    let apres = 0;
    liens.forEach((l, i) => {
      l.dedans = dates(l.interne)[0];
      l.av = dates(s.slice(Math.max(i ? liens[i - 1].fin : 0, l.debut - 900), l.debut)).pop();
      l.ap = dates(s.slice(l.fin, Math.min(i + 1 < liens.length ? liens[i + 1].debut : s.length, l.fin + 900)))[0];
      if (l.av) avant++;
      if (l.ap) apres++;
    });
    // La page place ses dates toujours du même côté : on suit la majorité.
    const cote = apres > avant ? 'ap' : 'av';
    return liens.map((l) => ({ titre: l.titre, lien: l.lien, date: l.dedans || l[cote] || l.dateLien || null, resume: '', texte: '', agence: '' })).filter((x) => x.date);
  }

  /* La plus longue liste d'objets, dont les champs sont reconnus à leur nom. */
  function lireJsonAuto(brut, source) {
    const listes = [];
    (function voir(v, n) {
      if (n > 5 || !v || typeof v !== 'object') return;
      if (Array.isArray(v)) {
        if (v.length && v[0] && typeof v[0] === 'object' && !Array.isArray(v[0])) listes.push(v);
        v.slice(0, 3).forEach((x) => voir(x, n + 1));
      } else Object.values(v).forEach((x) => voir(x, n + 1));
    })(JSON.parse(brut), 0);
    listes.sort((a, b) => b.length - a.length);
    const champ = (x, re) => aplatir(x[Object.keys(x).find((k) => re.test(k) && aplatir(x[k]))]);
    for (const l of listes) {
      const r = l
        .map((x) => ({
          titre: enTexte(champ(x, /^(title|titre|name|headline|nom)/i)),
          lien: lienAbsolu(champ(x, /^(html_url|link|url|lien|permalink|view_node|path)/i), source.url),
          date: lireDate(champ(x, /(publi.*(date|on|at)|^date|posted|issued|created|updated|publication)/i), source.ordreDate),
          resume: enTexte(champ(x, /(summary|abstract|teaser|description|excerpt|resume)/i)),
          texte: '',
          agence: enTexte(champ(x, /(agenc|author|department)/i)).slice(0, 160)
        }))
        .filter((x) => x.titre && x.lien && x.date);
      if (r.length >= 3) return r;
    }
    return [];
  }
  return { liens: lireLiens, jsonauto: lireJsonAuto };
};
