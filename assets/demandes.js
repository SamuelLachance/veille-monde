/* Veille Monde — onglet « Sur demande » : enquêtes complètes sur un sujet précis demandé. */
(function () {
  'use strict';
  const V = window.Veille;
  const h = V.h;
  const etat = V.etat;
  const D = { liste: null, rapports: {}, erreur: '', choisi: '' };
  const TYPE = { officiel: 'Officiel', verification: 'Vérification', media: 'Média', 'etat-russe': 'Média d’État russe', reseau: 'Réseau social' };

  async function lireJson(adresse) {
    const r = await fetch(adresse + '?t=' + Math.floor(Date.now() / 60000), { cache: 'no-store' });
    if (!r.ok) throw new Error('réponse ' + r.status);
    return r.json();
  }

  async function chargerListe() {
    try {
      D.liste = await lireJson('data/demandes/index.json');
    } catch (e) {
      D.erreur = e.message;
      D.liste = [];
    }
    if (etat.vue === 'demandes') V.rendre();
  }

  async function chargerRapport(id) {
    if (D.rapports[id]) return;
    D.rapports[id] = 'chargement';
    try {
      D.rapports[id] = await lireJson('data/demandes/' + encodeURIComponent(id) + '.json');
    } catch (e) {
      D.rapports[id] = { erreur: e.message };
    }
    if (etat.vue === 'demandes') V.rendre();
  }

  const liste = (titre, l) => (l && l.length ? h('section', null, h('h3', null, titre), h('ul', null, l.map((x) => h('li', null, x)))) : null);

  // Barre simple : la part de chances que le document soit authentique.
  function jauge(p) {
    const n = Math.max(0, Math.min(100, Number(p) || 0));
    const couleur = n < 20 ? 'var(--rouge, #c0392b)' : n < 60 ? 'var(--orange, #d68910)' : 'var(--vert, #1e8449)';
    return h('div', { class: 'carte', style: { margin: '12px 0' } },
      h('p', { style: { margin: '0 0 6px', fontWeight: '600' } }, `Probabilité que ce soit vrai : ${n} %`),
      h('div', { style: { background: 'var(--fond-2, #ddd)', borderRadius: '6px', height: '14px', overflow: 'hidden' } },
        h('div', { style: { width: n + '%', minWidth: '4px', height: '100%', background: couleur } })));
  }

  function rapport(r) {
    if (r === 'chargement') return V.vide('Chargement du rapport…');
    if (r.erreur) return V.vide('Rapport indisponible (' + r.erreur + ').');
    const qui = (r.quiEstDerriere && r.quiEstDerriere.hypotheses) || [];
    return h('article', { class: 'carte' },
      h('p', { class: 'direct-meta' }, 'Enquête du ' + r.date),
      h('h2', null, r.sujet),
      h('p', { style: { fontStyle: 'italic' } }, r.question),
      h('p', { style: { fontSize: '18px', fontWeight: '700' } }, r.verdict),
      typeof r.probabiliteVrai === 'number' ? jauge(r.probabiliteVrai) : null,
      r.justificationProbabilite ? h('p', { class: 'direct-note' }, r.justificationProbabilite) : null,
      h('section', null, h('h3', null, 'En bref'), h('p', null, r.resume)),
      (r.sections || []).map((s) => h('section', null, h('h3', null, s.titre), String(s.texte || '').split(/\n+/).map((p) => h('p', null, p)))),
      r.chronologie && r.chronologie.length
        ? h('section', null, h('h3', null, 'Chronologie'), h('ol', null, r.chronologie.map((c) => h('li', null, h('strong', null, c.date + ' — '), c.fait, c.source ? h('span', { class: 'direct-meta' }, ' (' + c.source + ')') : null))))
        : null,
      liste('Ce qui va dans le sens du vrai', r.pourAuthenticite),
      liste('Ce qui va dans le sens du faux', r.contreAuthenticite),
      qui.length
        ? h('section', null, h('h3', null, 'Qui est derrière ? (hypothèses)'), h('ul', null, qui.map((x) => h('li', null, h('strong', null, `${x.acteur} — ${x.probabilite} %`), ' : ', x.elements))))
        : null,
      r.documents && r.documents.length
        ? h('section', null, h('h3', null, `Documents d’époque numérisés (${r.documents.length})`), h('ul', null, r.documents.map((x) => h('li', null,
            V.urlSure(x.url) ? h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.titre) : x.titre,
            h('span', { class: 'direct-meta' }, ' — ' + [x.auteur, x.date, x.bibliotheque, x.cote, x.langue].filter(Boolean).join(' · ')),
            x.dit ? h('div', { class: 'direct-note' }, x.dit) : null))))
        : null,
      liste('Conséquences', r.consequences),
      liste('Ce qu’on ne sait pas encore', r.inconnus),
      r.sources && r.sources.length
        ? h('section', null, h('h3', null, `Sources lues (${r.sources.length})`), h('ul', null, r.sources.map((s) => h('li', null,
            V.urlSure(s.url) ? h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.titre || s.url) : s.titre,
            h('span', { class: 'direct-meta' }, ` — ${s.media || ''}${s.date ? ', ' + s.date : ''}${s.type ? ' · ' + (TYPE[s.type] || s.type) : ''}`)))))
        : null);
  }

  etat.rendus.demandes = function () {
    if (!D.liste) {
      chargerListe();
      return V.vide('Chargement des enquêtes…');
    }
    if (!D.liste.length) return V.vide(D.erreur ? 'Aucune enquête pour l’instant.' : 'Aucune enquête pour l’instant.');
    const id = D.choisi || D.liste[0].id;
    chargerRapport(id);
    return [
      h('div', { class: 'pub-tete' },
        h('div', null, h('h2', null, 'Sur demande'), h('p', null, 'Enquêtes complètes sur un sujet précis : faits, indices, sources et probabilité que ce soit vrai.')),
        h('div', { class: 'pub-reglages' }, h('select', { class: 'bouton', 'aria-label': 'Enquête', value: id, onchange: (ev) => { D.choisi = ev.target.value; V.rendre(); } },
          D.liste.map((x) => h('option', { value: x.id }, `${x.sujet} (${x.date})`))))),
      rapport(D.rapports[id] || 'chargement')
    ];
  };
})();
