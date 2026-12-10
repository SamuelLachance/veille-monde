#!/usr/bin/env node
'use strict';
/*
 * Surveillance des sources d'origine : ajoute au robot les pages où les auteurs des faits publient.
 *   node outils/ajouter-origines.js sortie1.json [sortie2.json ...]
 * Lit le champ "nouvellesSources" des fichiers de sortie des agents, teste chaque adresse une seule fois
 * (robots.txt respecté, aucun contournement), et l'ajoute à data/flux/sources.json si le robot sait la lire.
 * Les adresses illisibles vont dans data/flux/origines-a-revoir.json.
 */
const fs = require('fs');
const path = require('path');
const flux = require('../lib/flux');
const racine = path.join(__dirname, '..');
const F = path.join(racine, 'data', 'flux', 'sources.json');
const REVOIR = path.join(racine, 'data', 'flux', 'origines-a-revoir.json');
const AGENT = 'VeilleMonde-collecteur/1.0 (+https://sourcedepoque.ca)';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const lireJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

async function autorise(url) {
  try {
    const u = new URL(url);
    const r = await fetch(u.origin + '/robots.txt', { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return true;
    let pourNous = false;
    const interdits = [];
    for (const ligne of (await r.text()).split(/\r?\n/)) {
      const [cle, ...reste] = ligne.split(':');
      const val = reste.join(':').trim();
      if (/^user-agent$/i.test(cle.trim())) pourNous = val === '*' || /veillemonde/i.test(val);
      else if (pourNous && /^disallow$/i.test(cle.trim()) && val) interdits.push(val);
    }
    return !interdits.some((p) => u.pathname.startsWith(p));
  } catch {
    return true;
  }
}

(async () => {
  const fichiers = process.argv.slice(2);
  if (!fichiers.length) return console.log('Usage : node outils/ajouter-origines.js sortie.json [...]');
  const S = lireJson(F, { sources: [] });
  const revoir = lireJson(REVOIR, []);
  const connues = new Set(S.sources.map((s) => s.url.replace(/\/$/, '')));
  const ids = new Set(S.sources.map((s) => s.id));
  const proposees = new Map();
  for (const f of fichiers) for (const n of lireJson(f, {}).nouvellesSources || []) {
    try {
      const u = new URL(n.url).href;
      if (!connues.has(u.replace(/\/$/, '')) && !proposees.has(u)) proposees.set(u, n);
    } catch {}
  }
  let ajout = 0;
  for (const [url, n] of proposees) {
    const pays = String(n.pays || '').toLowerCase();
    let raison = '';
    try {
      if (!(await autorise(url))) raison = 'robots.txt interdit';
      else {
        const r = await fetch(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) raison = 'HTTP ' + r.status;
        else {
          const texte = await r.text();
          const essai = (type) => { try { return flux.lireFlux(texte, { id: 'essai', url, type, pays }).length; } catch { return 0; } };
          const type = /<(rss|feed|rdf:RDF)\b/i.test(texte.slice(0, 3000)) ? 'rss' : 'liens';
          if (!essai(type)) raison = 'aucun élément daté lisible';
          else {
            let id = (pays || 'monde') + '-or-' + new URL(url).hostname.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 30);
            for (let k = 2; ids.has(id); k++) id = id.replace(/-\d+$/, '') + '-' + k;
            ids.add(id);
            S.sources.push({ id, nom: String(n.nom || new URL(url).hostname).slice(0, 120), famille: 'agence', pays: pays || null, region: null, type, url, texteComplet: false, minutes: 60 });
            ajout++;
          }
        }
      }
    } catch (e) {
      raison = e.name === 'TimeoutError' ? 'délai dépassé' : e.message;
    }
    if (raison) revoir.push({ url, nom: n.nom || '', pays, raison, date: new Date().toISOString().slice(0, 10) });
    console.log(raison ? `non ajoutée (${raison}) : ${url}` : `ajoutée : ${url}`);
    await attendre(2000);
  }
  fs.writeFileSync(F, JSON.stringify(S, null, 1) + '\n');
  fs.writeFileSync(REVOIR, JSON.stringify(revoir, null, 1) + '\n');
  console.log(`${ajout} source(s) d'origine ajoutée(s) sur ${proposees.size} proposée(s).`);
})();
