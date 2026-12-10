'use strict';

const { lienAbsolu } = require('./flux');

const PAR_PAYS = 24;

function parPays(liste) {
  const comptes = new Map();
  return liste.filter(({ pays }) => {
    const n = comptes.get(pays) || 0;
    if (n >= PAR_PAYS) return false;
    comptes.set(pays, n + 1);
    return true;
  });
}

function publicationsActualites(releve) {
  if (!releve) return { releve: null, publications: [] };
  const sources = new Map(releve.sources.map((s) => [s.id, s]));
  const publications = parPays(releve.signaux.filter((s) => {
    const source = sources.get(s.source);
    return source && !source.media && !s.source.startsWith('tg-') &&
      !s.registre && s.dateConnue !== false && /^https?:\/\//.test(s.lien);
  }).map((s) => ({
    titre: s.titre, date: s.date, pays: s.pays, source: s.service, lien: s.lien
  })));
  return { releve: releve.genere, publications };
}

function fichesActualites(meta, evenements) {
  const pays = Object.fromEntries(meta.paysSuivis.map(({ id, nom }) => [id, nom]));
  const categories = new Map(meta.categories.map(({ id, nom }) => [id, nom]));
  const fiches = parPays(evenements.flatMap((e) => {
    const origine = e.sources.find((s) => s.nature === 'origine' && lienAbsolu(s.url));
    if (!origine) return [];
    return [{
      id: e.id, titre: e.titre, date: e.date, precision: e.date_precision, pays: e.veille,
      sujet: categories.get(e.categorie), resume: e.resume, source: origine.media
    }];
  }).sort((a, b) => b.date.localeCompare(a.date)));
  return { pays, fiches };
}

module.exports = { fichesActualites, publicationsActualites };
