#!/usr/bin/env node
'use strict';
/* Cherche dans chaque article le crédit de son image d'aperçu. N'invente rien : sinon « non indiqué ». */
const path = require('path');
const { Depot } = require('../lib/depot');
const { enTexte } = require('../lib/flux');
const depot = new Depot(path.join(__dirname, '..', 'data'));
const AGENCES = /\b(AFP|Reuters|Getty Images|Associated Press|La Presse Canadienne|The Canadian Press|Presse Canadienne|Bloomberg|EPA(?:-EFE)?|dpa|ANSA|TASS|Anadolu|Shutterstock|iStock|Adobe Stock|Alamy|SIPA|MAXPPP|Abaca|Keystone|Xinhua|NurPhoto|Wikimedia|DVIDS|U\.S\. (?:Army|Navy|Air Force|Marine Corps))\b/i;

function trouver(html, urlImage) {
  // 1. Données structurées de l'article.
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j;
    try {
      j = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const pile = [j];
    while (pile.length) {
      const x = pile.pop();
      if (!x || typeof x !== 'object') continue;
      const nom = (v) => (v && typeof v === 'object' ? v.name || '' : v || '');
      if (/ImageObject/.test(String(x['@type'] || ''))) {
        const c = nom(x.creditText) || nom(x.copyrightHolder) || nom(x.copyrightNotice) || nom(Array.isArray(x.creator) ? x.creator[0] : x.creator);
        if (c && String(c).length > 1) return { titulaire: enTexte(c).slice(0, 140), origine: 'données de l’article' };
      }
      for (const v of Object.values(x)) if (v && typeof v === 'object') pile.push(v);
    }
  }
  // 2. Légende placée près de cette image.
  const nom = new URL(urlImage).pathname.split('/').pop().replace(/\.\w+$/, '').slice(0, 40);
  const i = nom.length > 6 ? html.indexOf(nom, html.indexOf('<body')) : -1;
  const zones = [];
  if (i > 0) zones.push(html.slice(i, i + 2500));
  for (const m of html.matchAll(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/gi)) { zones.push(m[1]); if (zones.length > 2) break; }
  for (const z of zones) {
    const t = enTexte(z).slice(0, 700);
    const m = /(?:©|Photo\s*:|Crédit(?: photo)?\s*:|Photo by|Photo credit\s*:?|Credit\s*:|Image\s*:)\s*([^.;|\n]{3,90})/i.exec(t);
    if (m) return { titulaire: m[1].trim().slice(0, 140), origine: 'légende de l’article' };
    const a = AGENCES.exec(t);
    if (a) return { titulaire: a[0], origine: 'légende de l’article' };
  }
  return null;
}

(async () => {
  const l = depot.tousEvenements().filter((e) => e.apercu && !e.apercu.droits);
  const R = [];
  let k = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (k < l.length) {
        const e = l[k++];
        let d = null;
        try {
          const r = await fetch(e.apercu.page, { headers: { 'user-agent': 'VeilleMonde-collecteur/1.0 (+https://sourcedepoque.ca)' }, signal: AbortSignal.timeout(15000) });
          if (r.ok) d = trouver((await r.text()).slice(0, 900000), e.apercu.url);
        } catch {
          /* article illisible */
        }
        R.push([e.id, d]);
      }
    })
  );
  let n = 0;
  for (const [id, d] of R) {
    const e = depot.trouver(id).evenement;
    if (d) n++;
    depot.modifierEvenement(id, { apercu: { ...e.apercu, droits: d ? d.titulaire : 'non indiqué', origineDroits: d ? d.origine : '' } });
  }
  depot.genererBundle();
  console.log(`${n} titulaires trouvés sur ${R.length}.`);
})();
