#!/usr/bin/env node
'use strict';
/*
 * Applique la reprise des fiches selon la règle des sources d'origine.
 *   node outils/appliquer-reprise.js ../reprise/sortie-1.json [...]
 * - "maj" : fiche réécrite. Remplacée seulement si elle cite au moins une source { nature: "origine" }.
 * - "retirer" : fiche sans source d'origine trouvée. Retirée du registre et changée en piste.
 * Les "nouvellesSources" se traitent ensuite avec outils/ajouter-origines.js.
 */
const fs = require('fs');
const path = require('path');
const { Depot } = require('../lib/depot');
const depot = new Depot(path.join(__dirname, '..', 'data'));
// --sans-retrait : applique seulement les fiches refaites (les retraits attendent un second passage).
const sansRetrait = process.argv.includes('--sans-retrait');
const fichiers = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const bilan = { remplacees: 0, refusees: [], retirees: 0, pistes: 0, absentes: 0 };
const existe = new Set(depot.tousEvenements().map((e) => e.id));
for (const f of fichiers) {
  let s;
  try {
    s = JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    console.error(`illisible : ${f} (${e.message})`);
    continue;
  }
  const bonnes = [];
  for (const e of s.maj || []) {
    if (!existe.has(e.id)) bilan.absentes++;
    else if (!(e.sources || []).some((x) => x && x.nature === 'origine')) bilan.refusees.push(e.id);
    else {
      // L'aperçu de l'article sert aux tweets : on le garde s'il a disparu. Une photo retirée exprès (victime, mauvais sujet) reste retirée.
      const avant = depot.tousEvenements().find((y) => y.id === e.id);
      if (avant && !e.apercu && avant.apercu) e.apercu = avant.apercu;
      bonnes.push(e);
    }
  }
  if (bonnes.length) {
    const r = depot.importer(bonnes, { origine: 'reprise-origine', mode: 'remplacer' });
    bilan.remplacees += r.mis_a_jour.length;
    for (const x of r.erreurs || []) bilan.refusees.push(x.id || x);
  }
  const pistes = [];
  for (const x of sansRetrait ? [] : s.retirer || []) {
    if (!x || !existe.has(x.id)) continue;
    const e = depot.tousEvenements().find((y) => y.id === x.id);
    depot.supprimerEvenement(x.id);
    existe.delete(x.id);
    bilan.retirees++;
    const p = x.piste || {};
    pistes.push({
      id: 'piste-origine-' + x.id,
      titre: String(p.titre || "Source d'origine à trouver : " + (e ? e.titre : x.id)).slice(0, 200),
      description: String(p.texte || x.raison || '').slice(0, 1500) || "Fiche retirée : aucune source d'origine lisible.",
      pourquoi: "Fiche retirée par la règle des sources d'origine : " + String(x.raison || 'aucune source d’origine trouvée').slice(0, 300),
      url: (p.liens && p.liens[0]) || (e && e.sources[0] && e.sources[0].url) || null,
      theme: e ? e.categorie : null,
      veille: e ? e.veille : null
    });
  }
  if (pistes.length) bilan.pistes += depot.enregistrerPistes(pistes, { remplacer: true }).ajoutees.length;
}
console.log(`${bilan.remplacees} fiche(s) refaite(s), ${bilan.retirees} retirée(s), ${bilan.pistes} piste(s) créée(s), ${bilan.absentes} inconnue(s).`);
if (bilan.refusees.length) console.log(`Refusées (aucune source d'origine) : ${bilan.refusees.join(', ')}`);
