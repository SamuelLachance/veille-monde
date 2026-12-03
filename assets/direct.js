/* Veille Monde — onglet « En direct » : publications officielles repérées par le collecteur. */
(function () {
  'use strict';
  const V = window.Veille;
  const h = V.h;
  const etat = V.etat;
  const ADRESSE_PUBLIQUE = 'https://raw.githubusercontent.com/SamuelLachance/veille-monde/flux/signaux.json';
  const RELANCE_MS = 2 * 60000;
  const LOT = 40;
  const D = (etat.direct = { donnees: null, erreur: null, theme: '', niveau: '', famille: '', q: '', limite: LOT, charge: 0 });
  let enCours = null;

  function charger() {
    if (enCours) return enCours;
    const adresses = etat.public ? [ADRESSE_PUBLIQUE, 'data/flux.json'] : [ADRESSE_PUBLIQUE];
    enCours = (async () => {
      let derniere = null;
      for (const a of adresses) {
        try {
          const r = await fetch(`${a}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' });
          if (!r.ok) throw new Error(`réponse ${r.status}`);
          const j = await r.json();
          if (!Array.isArray(j.signaux) || !Array.isArray(j.sources)) throw new Error('fichier incomplet');
          D.donnees = j;
          D.erreur = null;
          return;
        } catch (err) {
          derniere = err;
        }
      }
      D.erreur = derniere ? derniere.message : 'inconnue';
    })().finally(() => {
      D.charge = Date.now();
      enCours = null;
      if (V.surDirect) V.surDirect(D.donnees);
      if (etat.vue === 'direct') V.rendre();
    });
    return enCours;
  }

  function ilYa(iso) {
    const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (!Number.isFinite(min)) return 'date inconnue';
    if (min < 2) return 'à l’instant';
    if (min < 90) return `il y a ${min} min`;
    if (min < 48 * 60) return `il y a ${Math.round(min / 60)} h`;
    return `il y a ${Math.round(min / 1440)} jours`;
  }

  const nombre = (n) => Number(n || 0).toLocaleString('fr-CA');
  const nomDe = (liste, id) => ((liste || []).find((x) => x.id === id) || { nom: id }).nom;

  const CATEGORIE = { espionnage: 'espionnage', ingerence: 'ingerence-politique', cyber: 'cyber', sabotage: 'sabotage-infrastructure', terrorisme: 'violence-ciblee', militaire: 'militaire-arctique', sanctions: 'reponse-officielle', detention: 'canadiens-etranger', controle: 'reponse-officielle' };
  const ACTEUR = { russie: 'Russie', chine: 'Chine', iran: 'Iran', 'coree-nord': 'Corée du Nord', inde: 'Inde' };
  let cache = { source: null, liste: [] };

  /* Chaque rapport prend la forme d'une fiche : mêmes filtres, même liste, même tiroir que la chronologie. */
  V.evenementsDirect = function () {
    const g = etat.genreDirect || '';
    if (g === 'fiches') return etat.d.evenements;
    // Un rapport déjà devenu une fiche n'apparaît qu'une fois.
    const r = rapports().filter((e) => !e.signal.registre);
    return g === 'rapports' ? r : [...r, ...etat.d.evenements];
  };

  function rapports() {
    const d = D.donnees;
    if (!d) return [];
    if (cache.source === d) return cache.liste;
    const liste = d.signaux.map((s) => {
      const mots = (s.raisons || []).filter((r) => r.points > 0).slice(0, 4).map((r) => `« ${r.mot.replace(/\*/g, '…')} »`).join(', ');
      const acteurs = (s.etats || []).map((x) => ACTEUR[x]).filter(Boolean);
      const e = { id: 'direct-' + s.id, signal: s, service: s.service, date: V.jourLocal(s.date), tri: s.date, date_precision: 'jour', titre: s.titre, resume: `Repéré pour : ${mots || 'source à fort intérêt'}.`, details: '', veille: s.pays, territoire: '', lieu: s.region ? V.nomRegion(s.pays, s.region) : V.nomPays(s.pays), pays: V.nomPays(s.pays), province: s.region, categorie: CATEGORIE[s.themes[0]] || 'inexplique', acteurs: acteurs.length ? acteurs : ['Inconnu'], cibles: [], statut: 'non-verifie', fiabilite: '', suspicion: 1, anomalies: [], hypotheses: [], dossier: null, tags: [], sources: [{ titre: s.titre, media: s.service, url: s.lien }], cree: s.vu };
      e._txt = V.simplifier([e.titre, s.service, s.agence, e.lieu, e.pays, ...e.acteurs].join(' '));
      etat.parId.set(e.id, e);
      return e;
    });
    cache = { source: d, liste };
    return liste;
  }

  V.ficheSignal = function (e) {
    const s = e.signal;
    const url = V.urlSure(s.lien);
    return h('div', { class: 'detail' },
      h('span', { class: 'direct-niveau ' + s.niveau }, s.niveau === 'prioritaire' ? 'Prioritaire' : 'À examiner'),
      h('h2', { id: 'tiroir-titre' }, e.titre),
      h('div', { class: 'quand' }, `${s.dateConnue === false ? 'Vu le ' : ''}${V.formaterDate(e.date, 'jour')} · ${e.lieu}`),
      h('section', null, h('h3', null, 'Le rapport'), h('p', null, `Publié par : ${s.service}${s.agence && s.agence !== s.service ? ' — ' + s.agence : ''}.`), url ? h('p', null, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Lire le rapport officiel')) : null, h('p', null, s.texteLu ? 'Le programme a lu le texte complet.' : `Le programme n’a lu que le titre et le résumé${s.motifNonLu ? ` (${s.motifNonLu})` : ''}.`)),
      h('section', null, h('h3', null, 'Pourquoi il est ici'), h('ul', null, (s.raisons || []).filter((r) => r.points > 0).map((r) => h('li', null, `« ${r.mot.replace(/\*/g, '…')} » dans le ${r.ou}`))), (s.etats || []).length ? h('p', null, `Pays cités : ${s.etats.map((x) => nomDe(D.donnees.etats, x)).join(', ')}.`) : null),
      s.registre && etat.parId.has(s.registre) ? h('button', { class: 'bouton', type: 'button', onclick: () => V.ouvrirEvenement(s.registre) }, 'Voir la fiche vérifiée') : null,
      h('p', { class: 'note-analyse' }, 'Rapport non vérifié. Toute personne nommée est présumée innocente.'));
  };

  function rendreDirect(liste) {
    if (!enCours && (!D.donnees ? !D.erreur : Date.now() - D.charge > RELANCE_MS)) charger();
    const d = D.donnees;
    const etatReleve = d ? `Dernier relevé ${ilYa(d.genere)}${Date.now() - Date.parse(d.genere) > 36e5 ? ' (en retard)' : ''}.` : D.erreur ? `Nouveaux rapports indisponibles (${D.erreur}).` : 'Chargement des nouveaux rapports…';
    const vue = V.rendreChronologie(liste, `${etatReleve} Les nouveaux rapports ne sont pas vérifiés. Cliquez pour le détail.`);
    if (!d) return vue;
    const pannes = d.sources.filter((s) => s.erreur);
    return [
      vue,
      h('details', { class: 'carte', style: { marginTop: '18px' } }, h('summary', null, `Sources : ${d.sources.length - pannes.length} lues sur ${d.sources.length} · ${nombre(d.enAttente)} publications en attente de lecture`), h('div', { class: 'direct-sources' }, h('table', { class: 'tableau' }, h('thead', null, h('tr', null, ['Source', 'Pays', 'Dernière lecture'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', null, d.sources.slice().sort((a, b) => (a.erreur ? 0 : 1) - (b.erreur ? 0 : 1) || a.nom.localeCompare(b.nom, 'fr')).map((s) => h('tr', null, h('td', null, s.nom, s.erreur ? h('div', { class: 'direct-alerte' }, `Panne : ${s.erreur}`) : null), h('td', null, V.nomPays(s.pays)), h('td', null, s.succes ? ilYa(s.succes) : 'jamais')))))))
    ];
  }

  etat.rendus.direct = rendreDirect;
  V.chargerDirect = charger;
  V.ilYa = ilYa;
  // La page reste ouverte : on relit le direct toutes les cinq minutes quand elle est visible.
  setInterval(() => {
    charger();
  }, RELANCE_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && etat.vue === 'direct' && Date.now() - D.charge > RELANCE_MS) charger();
  });
})();
