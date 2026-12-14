'use strict';

const fs = require('fs');
const path = require('path');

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
    id: s.id, titre: s.titre, date: s.date, pays: s.pays, source: s.service, lien: s.lien, resume: s.extrait
  })));
  return { releve: releve.genere, publications };
}

function indexActualites(dossier) {
  if (!fs.existsSync(dossier)) return [];
  const articles = fs.readdirSync(dossier).filter((nom) => nom !== 'index.json' && /^[a-z0-9-]+\.json$/.test(nom)).map((nom) => {
    const article = JSON.parse(fs.readFileSync(path.join(dossier, nom), 'utf8'));
    if (nom !== article.id + '.json' || !/^\d{4}-\d{2}-\d{2}$/.test(article.date) ||
        !article.titre || !article.chapeau ||
        !article.sections?.some((s) => /comment on le sait/i.test(s.titre)) ||
        !article.documents?.length || article.documents.some((d) => !d.titre || !/^https?:\/\//.test(d.url))) {
      throw new Error(`Actualité incomplète : ${nom}`);
    }
    if (article.masque) return null;
    const mots = article.sections.flatMap((s) => s.paragraphes || []).join(' ').trim().split(/\s+/).length;
    return {
      id: article.id, titre: article.titre, chapeau: article.chapeau, date: article.date,
      rubrique: article.rubrique, annee: article.annee, image: article.image?.url, minutes: Math.max(1, Math.round(mots / 230))
    };
  });
  return articles.filter(Boolean).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id, 'fr'));
}

module.exports = { indexActualites, publicationsActualites };
