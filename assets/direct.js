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
  const nomPays = (id) => ((etat.d.meta.paysSuivis || []).find((p) => p.id === id) || { nom: id }).nom;

  function choix(titre, cle, valeur, options, surChoix) {
    return h(
      'label',
      { class: 'champ', style: { flex: '0 1 220px' } },
      h('span', null, titre),
      h('select', { value: valeur, 'data-cle': cle, onchange: (ev) => surChoix(ev.target.value) }, options.map(([v, n]) => h('option', { value: v }, n)))
    );
  }

  function carte(s, d) {
    const url = V.urlSure(s.lien);
    const pourquoi = (s.raisons || []).filter((r) => r.points > 0).slice(0, 5);
    const pays = nomPays(s.pays) + (s.region ? ` (${s.region})` : '');
    return h(
      'article',
      { class: 'anomalie' },
      h(
        'header',
        null,
        h('span', { class: 'direct-niveau ' + s.niveau }, s.niveau === 'prioritaire' ? 'Prioritaire' : 'À examiner'),
        h('span', { class: 'direct-meta' }, `${s.service}${s.agence && s.agence !== s.service ? ' — ' + s.agence : ''} · ${pays} · ${s.dateConnue === false ? 'vu le ' : ''}${V.dateCourte(V.jourLocal(s.date))} (${ilYa(s.date)})`)
      ),
      h('h3', { class: 'direct-titre' }, url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, s.titre) : s.titre),
      h('p', { class: 'direct-pourquoi' }, 'Pourquoi : ', pourquoi.length ? pourquoi.map((r) => `« ${r.mot.replace(/\*/g, '…')} » (${r.ou})`).join(', ') : 'source à fort intérêt', s.etats && s.etats.length ? ` · pays cités : ${s.etats.map((e) => nomDe(d.etats, e)).join(', ')}` : '', ` · note ${String(s.note).replace('.', ',')}`),
      h(
        'p',
        { class: 'direct-pourquoi' },
        s.texteLu ? 'Texte complet examiné.' : `Titre et résumé seulement${s.motifNonLu ? ` (${s.motifNonLu})` : ''}.`,
        s.registre && etat.parId.has(s.registre) ? [' ', h('button', { class: 'bouton discret', type: 'button', onclick: () => V.ouvrirEvenement(s.registre) }, 'Déjà au registre : voir la fiche')] : null
      )
    );
  }

  function rendreDirect() {
    if (!D.donnees && !enCours && !D.erreur) charger();
    else if (Date.now() - D.charge > RELANCE_MS && !enCours) charger();
    if (!D.donnees) {
      return h('div', { class: 'cadre' }, D.erreur ? V.vide('Le direct est indisponible.', `Détail : ${D.erreur}. Nouvel essai automatique dans quelques minutes.`) : V.vide('Chargement du direct…'));
    }
    const d = D.donnees;
    const pays = etat.filtres.veille || '';
    const base = d.signaux.filter((s) => !pays || s.pays === pays);
    const mots = V.simplifier(D.q).split(/\s+/).filter(Boolean);
    const visibles = base.filter(
      (s) =>
        (!D.theme || s.themes.includes(D.theme)) &&
        (!D.niveau || s.niveau === D.niveau) &&
        (!D.famille || s.famille === D.famille) &&
        mots.every((m) => V.simplifier(`${s.titre} ${s.service} ${s.agence || ''} ${s.region || ''}`).includes(m))
    );
    const sources = d.sources.filter((s) => !pays || s.pays === pays);
    const pannes = sources.filter((s) => s.erreur);
    const jamais = sources.filter((s) => !s.succes);
    const refaire = (champ) => (v) => {
      D[champ] = v;
      D.limite = LOT;
      V.rendre();
    };
    const retard = Date.now() - Date.parse(d.genere) > 3 * 36e5;

    return h(
      'div',
      { class: 'cadre' },
      h(
        'div',
        { class: 'carte direct-tete' },
        h('p', null, h('strong', null, `Dernier relevé : ${ilYa(d.genere)}.`), ` ${sources.length - jamais.length} sources officielles lues sur ${sources.length}. Sur 7 jours, tous pays : ${nombre(d.sept.examines)} publications examinées, ${nombre(d.sept.retenus)} retenues.`),
        retard ? h('p', { class: 'direct-alerte' }, 'Attention : le relevé automatique a plus de trois heures de retard.') : null,
        d.enAttente ? h('p', null, `${nombre(d.enAttente)} publications attendent la lecture de leur texte.`) : null,
        D.erreur ? h('p', { class: 'direct-alerte' }, `La dernière actualisation a échoué (${D.erreur}); voici la version précédente.`) : null,
        h('p', { class: 'direct-note' }, 'Ce sont des signaux, pas des fiches. Un programme les choisit d’après des mots précis, sans jugement humain. Un communiqué n’est pas une preuve : toute personne nommée est présumée innocente. Les publications non retenues ne sont pas conservées.')
      ),
      h(
        'div',
        { class: 'filtres-rangee', style: { margin: '14px 0' } },
        h('label', { class: 'champ', style: { flex: '0 1 200px' } }, h('span', null, 'Pays suivi'), V.selectPays('direct-pays')),
        choix('Thème', 'direct-theme', D.theme, [['', 'Tous les thèmes'], ...d.themes.map((t) => [t.id, `${t.nom} (${base.filter((s) => s.themes.includes(t.id)).length})`])], refaire('theme')),
        choix('Niveau', 'direct-niveau', D.niveau, [['', 'Tous'], ['prioritaire', 'Prioritaire'], ['examiner', 'À examiner']], refaire('niveau')),
        choix('Origine', 'direct-famille', D.famille, [['', 'Toutes'], ['police', 'Police et justice'], ['agence', 'Autres agences publiques']], refaire('famille')),
        h('label', { class: 'champ', style: { flex: '1 1 220px' } }, h('span', null, 'Recherche'), h('input', { type: 'search', value: D.q, 'data-cle': 'direct-q', placeholder: 'Mot, service, région…', oninput: V.delai((ev) => refaire('q')(ev.target.value), 220) }))
      ),
      h('p', { class: 'direct-note', 'aria-live': 'polite' }, `${nombre(visibles.length)} signal${visibles.length > 1 ? 's' : ''}`),
      visibles.length ? visibles.slice(0, D.limite).map((s) => carte(s, d)) : V.vide('Aucun signal ne correspond.'),
      visibles.length > D.limite ? h('p', { style: { textAlign: 'center' } }, h('button', { class: 'bouton', type: 'button', 'data-cle': 'direct-plus', onclick: () => { D.limite += LOT; V.rendre(); } }, 'Afficher la suite')) : null,
      h(
        'details',
        { class: 'carte', style: { marginTop: '18px' } },
        h('summary', null, `Sources surveillées : ${sources.length}, dont ${pannes.length} en panne au dernier relevé`),
        h(
          'div',
          { class: 'direct-sources' },
          h(
            'table',
            { class: 'tableau' },
            h('thead', null, h('tr', null, ['Source', 'Pays', 'Dernière lecture', 'Plus récente publication', 'Examinées', 'Retenues'].map((t) => h('th', { scope: 'col' }, t)))),
            h(
              'tbody',
              null,
              sources
                .slice()
                .sort((a, b) => (a.erreur ? 0 : 1) - (b.erreur ? 0 : 1) || a.nom.localeCompare(b.nom, 'fr'))
                .map((s) => h('tr', null, h('td', null, s.nom, s.erreur ? h('div', { class: 'direct-alerte' }, `Panne : ${s.erreur}`) : null), h('td', null, nomPays(s.pays) + (s.region ? ` (${s.region})` : '')), h('td', null, s.succes ? ilYa(s.succes) : 'jamais'), h('td', null, s.dernier ? V.dateCourte(V.jourLocal(s.dernier)) : '—'), h('td', null, nombre(s.examines)), h('td', null, nombre(s.retenus))))
            )
          )
        )
      )
    );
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
