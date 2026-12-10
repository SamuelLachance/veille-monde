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

  function etatSource(s) {
    if (s.statutErreur === 403 || s.erreur === 'HTTP 403') {
      const reprise = s.reprise ? new Date(s.reprise).toLocaleString('fr-CA', { dateStyle: 'short', timeStyle: 'short' }) : '';
      return reprise ? `Accès refusé (HTTP 403). Nouvelle tentative à partir du ${reprise}.` : 'Accès refusé par la source (HTTP 403).';
    }
    return s.erreur;
  }

  const CATEGORIE = { guerre: 'guerre', espionnage: 'espionnage', ingerence: 'ingerence-politique', cyber: 'cyber', sabotage: 'sabotage-infrastructure', terrorisme: 'violence-ciblee', militaire: 'militaire-arctique', sanctions: 'reponse-officielle', detention: 'canadiens-etranger', controle: 'reponse-officielle', politique: 'politique', innovation: 'innovation', corruption: 'corruption', histoire: 'histoire' };
  const ACTEUR = { russie: 'Russie', ukraine: 'Ukraine', chine: 'Chine', iran: 'Iran', 'coree-nord': 'Corée du Nord', inde: 'Inde' };
  let cache = { source: null, liste: [] };

  /* Chaque rapport prend la forme d'une fiche : mêmes filtres, même liste, même tiroir que la chronologie. */
  V.evenementsDirect = function () {
    const g = etat.genreDirect || '';
    if (g !== 'rapports') return etat.d.evenements;
    // Un rapport déjà devenu une fiche n'apparaît qu'une fois.
    const connus = new Set(etat.d.evenements.flatMap((e) => e.sources.map((s) => s.url)));
    return rapports().filter((e) => !e.signal.registre && !connus.has(e.signal.lien));
  };

  function rapports() {
    const d = D.donnees;
    if (!d) return [];
    if (cache.source === d) return cache.liste;
    const liste = d.signaux.map((s) => {
      const mots = (s.raisons || []).filter((r) => r.points > 0).slice(0, 4).map((r) => `« ${r.mot.replace(/\*/g, '…')} »`).join(', ');
      const acteurs = (s.etats || []).map((x) => ACTEUR[x]).filter(Boolean);
      const e = { id: 'direct-' + s.id, signal: s, service: s.service, date: V.jourLocal(s.date), tri: s.date, date_precision: 'jour', titre: s.titre, resume: (s.extrait || '').trim() ? s.extrait.trim().slice(0, 260) + (s.extrait.trim().length > 260 ? '…' : '') : `Repéré pour : ${mots || 'source à fort intérêt'}.`, details: (s.extrait || '').trim().length > 260 ? '…' + s.extrait.trim().slice(260) + (s.extrait.length >= 1800 ? '… (suite dans le rapport officiel)' : '') : '', pourquoi: `Repéré pour : ${mots || 'source à fort intérêt'}. ${s.texteLu ? 'Texte complet lu par le programme.' : 'Titre et résumé seulement.'}`, tweet: V.brouillonSignal ? V.brouillonSignal(s) : '', suivi: '', maj: s.vu, veille: s.pays, territoire: '', lieu: s.region ? V.nomRegion(s.pays, s.region) : V.nomPays(s.pays), pays: V.nomPays(s.pays), province: s.region, categorie: CATEGORIE[s.themes[0]] || 'inexplique', acteurs: acteurs.length ? acteurs : ['Inconnu'], cibles: [], statut: 'non-verifie', fiabilite: '', suspicion: 1, anomalies: [], hypotheses: [], dossier: null, tags: [], sources: [{ titre: s.titre, media: s.service, url: s.lien }], cree: s.vu };
      e._txt = V.simplifier([e.titre, s.service, s.agence, e.lieu, e.pays, ...e.acteurs].join(' '));
      etat.parId.set(e.id, e);
      return e;
    });
    cache = { source: d, liste };
    return liste;
  }

  function rendreDirect(liste) {
    if (!enCours && (!D.donnees ? !D.erreur : Date.now() - D.charge > RELANCE_MS)) charger();
    const d = D.donnees;
    const etatReleve = d ? `Dernier relevé ${ilYa(d.genere)}${Date.now() - Date.parse(d.genere) > 36e5 ? ' (en retard)' : ''}.` : D.erreur ? `Nouveaux rapports indisponibles (${D.erreur}).` : 'Chargement des nouveaux rapports…';
    const vue = V.rendreChronologie(liste, `${etatReleve} Les nouveaux rapports ne sont pas vérifiés. Cliquez pour le détail.`);
    // Choix du tri : date (récents ou anciens), étoiles de viralité, importance.
    const valeur = etat.triDirect === 'etoiles' || etat.triDirect === 'importance' ? etat.triDirect : etat.ordre === 'asc' ? 'anciens' : 'recents';
    const choixTri = h('label', { class: 'tri-direct' }, 'Trier par ', h('select', { class: 'bouton', value: valeur, 'aria-label': 'Trier par', 'data-cle': 'direct-tri', onchange: (ev) => {
      const v = ev.target.value;
      if (v === 'recents' || v === 'anciens') { etat.triDirect = ''; etat.ordre = v === 'recents' ? 'desc' : 'asc'; } else etat.triDirect = v;
      V.rendre();
    } }, h('option', { value: 'recents' }, 'Plus récents'), h('option', { value: 'anciens' }, 'Plus anciens'), h('option', { value: 'etoiles' }, 'Étoiles (viralité)'), h('option', { value: 'importance' }, 'Importance')));
    if (!d) return [choixTri, vue];
    const pannes = d.sources.filter((s) => s.erreur);
    return [
      choixTri,
      vue,
      h('details', { class: 'carte', style: { marginTop: '18px' } }, h('summary', null, `Sources : ${d.sources.length - pannes.length} lues sur ${d.sources.length} · ${nombre(d.enAttente)} publications en attente de lecture`), h('div', { class: 'direct-sources' }, h('table', { class: 'tableau' }, h('thead', null, h('tr', null, ['Source', 'Pays', 'Dernière lecture'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', null, d.sources.slice().sort((a, b) => (a.erreur ? 0 : 1) - (b.erreur ? 0 : 1) || a.nom.localeCompare(b.nom, 'fr')).map((s) => h('tr', null, h('td', null, s.nom, s.erreur ? h('div', { class: 'direct-alerte' }, etatSource(s)) : null), h('td', null, V.nomPays(s.pays)), h('td', null, s.succes ? ilYa(s.succes) : 'jamais')))))))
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
