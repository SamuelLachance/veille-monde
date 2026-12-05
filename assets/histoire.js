/* Veille Monde — onglet « Histoire » : articles historiques écrits à partir de documents d'époque numérisés. */
(function () {
  'use strict';
  const V = window.Veille;
  const h = V.h;
  const etat = V.etat;
  const D = { liste: null, articles: {}, documents: {}, choisi: '', erreur: '' };

  async function lireJson(adresse) {
    const r = await fetch(adresse + '?t=' + Math.floor(Date.now() / 60000), { cache: 'no-store' });
    if (!r.ok) throw new Error('réponse ' + r.status);
    return r.json();
  }

  async function charger(cle, adresse, cible) {
    if (cible[cle]) return;
    cible[cle] = 'chargement';
    try {
      cible[cle] = await lireJson(adresse);
    } catch (e) {
      cible[cle] = { erreur: e.message };
    }
    if (etat.vue === 'histoire') V.rendre();
  }

  async function chargerListe() {
    try {
      D.liste = await lireJson('data/histoire/index.json');
    } catch (e) {
      D.erreur = e.message;
      D.liste = [];
    }
    if (etat.vue === 'histoire') V.rendre();
  }

  // Les documents d'époque viennent de l'enquête « Sur demande » liée à l'article.
  function blocDocuments(a) {
    if (!a.documents) return null;
    // Soit la liste est dans l'article, soit elle vient d'une enquête « Sur demande ».
    let r;
    if (Array.isArray(a.documents)) r = { documents: a.documents, inconnus: a.inconnus };
    else {
      charger(a.documents, 'data/demandes/' + encodeURIComponent(a.documents) + '.json', D.documents);
      r = D.documents[a.documents];
    }
    if (!r || r === 'chargement' || r.erreur || !r.documents) return null;
    return h('section', { class: 'histoire-docs' },
      h('h3', null, `Les documents d’époque que nous avons lus (${r.documents.length})`),
      h('ul', null, r.documents.map((x) => h('li', null,
        V.urlSure(x.url) ? h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.titre) : x.titre,
        h('span', { class: 'direct-meta' }, ' — ' + [x.auteur, x.date, x.bibliotheque, x.cote].filter(Boolean).join(' · ')))) ),
      r.inconnus && r.inconnus.length ? h('details', null, h('summary', null, 'Ce que nous n’avons pas pu lire ou vérifier'), h('ul', null, r.inconnus.map((x) => h('li', null, x)))) : null);
  }

  function copier(texte, quoi) {
    return h('button', { class: 'bouton', type: 'button', async onclick() { if (await V.copierTexte(texte)) V.avis(quoi + ' copié.'); } }, 'Copier le ' + quoi.toLowerCase());
  }

  function article(a) {
    if (a === 'chargement') return V.vide('Chargement de l’article…');
    if (a.erreur) return V.vide('Article indisponible (' + a.erreur + ').');
    return h('article', { class: 'carte histoire-article' },
      h('p', { class: 'direct-meta' }, 'Histoire · ' + a.date),
      h('h2', null, a.titre),
      h('p', { class: 'histoire-chapeau' }, a.chapeau),
      a.image && V.urlSure(a.image.url)
        ? h('figure', null, h('img', { src: a.image.url, alt: a.image.alt || '', loading: 'lazy', style: { maxWidth: '100%', borderRadius: '8px' } }),
            h('figcaption', { class: 'direct-meta' }, [a.image.credit, a.image.licence].filter(Boolean).join(' · ')))
        : null,
      a.methode ? h('p', { class: 'direct-note' }, a.methode) : null,
      (a.sections || []).map((s) => h('section', null, h('h3', null, s.titre), (s.paragraphes || []).map((p) => h('p', null, p)))),
      blocDocuments(a),
      a.tweetLong || a.tweetLongEn
        ? h('section', null, h('h3', null, 'Long tweet complet (X Premium, 25 000 caractères max)'),
            [[a.tweetLong, 'Long tweet', 'Français'], [a.tweetLongEn, 'Long tweet anglais', 'English']].filter((x) => x[0]).map(([t, quoi, langue]) =>
              h('details', { open: langue === 'Français', style: { margin: '8px 0' } },
                h('summary', null, `${langue} · ${t.length.toLocaleString('fr-CA')} caractères`),
                h('p', { style: { whiteSpace: 'pre-line' } }, t),
                copier(t, quoi))))
        : null,
      a.tweet || a.tweetEn
        ? h('section', null, h('h3', null, 'Tweets courts'),
            a.tweet ? h('p', { style: { whiteSpace: 'pre-line' } }, a.tweet) : null, a.tweet ? copier(a.tweet, 'Tweet') : null,
            a.tweetEn ? h('p', { style: { whiteSpace: 'pre-line', marginTop: '12px' } }, a.tweetEn) : null, a.tweetEn ? copier(a.tweetEn, 'Tweet anglais') : null)
        : null);
  }

  etat.rendus.histoire = function () {
    if (!D.liste) {
      chargerListe();
      return V.vide('Chargement des articles…');
    }
    if (!D.liste.length) return V.vide('Aucun article pour l’instant.');
    const id = D.choisi || D.liste[0].id;
    charger(id, 'data/histoire/' + encodeURIComponent(id) + '.json', D.articles);
    return [
      h('div', { class: 'pub-tete' },
        h('div', null, h('h2', null, 'Histoire'), h('p', null, 'Des articles écrits uniquement à partir de documents d’époque numérisés : chroniques, traités, manuscrits et archives.')),
        D.liste.length > 1
          ? h('div', { class: 'pub-reglages' }, h('select', { class: 'bouton', 'aria-label': 'Article', value: id, onchange: (ev) => { D.choisi = ev.target.value; V.rendre(); } }, D.liste.map((x) => h('option', { value: x.id }, x.titre))))
          : null),
      article(D.articles[id] || 'chargement')
    ];
  };
})();
