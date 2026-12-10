#!/usr/bin/env node
'use strict';
/*
 * Note l'adresse de l'image d'aperçu (og:image) que chaque média publie avec son article.
 * L'image n'est jamais copiée : seule son adresse et le nom du média sont gardés.
 *   node outils/apercus.js [--max 200]
 */
const path = require('path');
const { Depot } = require('../lib/depot');
const depot = new Depot(path.join(__dirname, '..', 'data'));
const i = process.argv.indexOf('--max');
const max = i > 0 ? Number(process.argv[i + 1]) : 1000;
const mauvais = /logo|default|placeholder|favicon|generic|social[-_]?share|fallback|avatar|icon|sprite/i;

async function apercu(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'VeilleMonde-collecteur/1.0 (+https://sourcedepoque.ca)' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) return null;
  const t = (await r.text()).slice(0, 400000);
  for (const m of t.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["']/i.test(m[0])) continue;
    const c = /content=["']([^"']+)["']/i.exec(m[0]);
    if (!c) continue;
    try {
      const u = new URL(c[1].replace(/&amp;/g, '&'), url);
      if (u.protocol === 'https:' && !mauvais.test(u.pathname) && u.href.length < 600) return u.href;
    } catch {
      /* adresse invalide */
    }
  }
  return null;
}

(async () => {
  const l = depot.tousEvenements().filter((e) => e.tweet && !e.apercu && e.sources.length).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, max);
  const pris = new Set(depot.tousEvenements().map((e) => e.apercu && e.apercu.url).filter(Boolean));
  const trouves = [];
  let k = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (k < l.length) {
        const e = l[k++];
        for (const s of e.sources.slice(0, 3)) {
          let u = null;
          try {
            u = await apercu(s.url);
          } catch {
            /* source illisible */
          }
          if (u && !pris.has(u)) {
            pris.add(u);
            trouves.push([e.id, { url: u, media: s.media, page: s.url }]);
            break;
          }
        }
      }
    })
  );
  for (const [id, a] of trouves) depot.modifierEvenement(id, { apercu: a });
  depot.genererBundle();
  console.log(`${trouves.length} aperçus trouvés pour ${l.length} fiches.`);
})();
