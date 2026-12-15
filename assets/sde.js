/* Source d'époque — la mémoire de lecture reste dans le navigateur. */
(function () {
  'use strict';

  const EPOQUES = [
    { id: 'antiquite', nom: 'Antiquité', bornes: 'jusqu’en 476', accroche: 'Rome, la Grèce, Carthage…' },
    { id: 'moyen-age', nom: 'Moyen Âge', bornes: '476 – 1492', accroche: 'Rois, chroniqueurs et croisades' },
    { id: 'temps-modernes', nom: 'Temps modernes', bornes: '1492 – 1789', accroche: 'Renaissance, explorations, Versailles' },
    { id: 'xixe', nom: 'Le XIXe siècle', bornes: '1789 – 1914', accroche: 'Révolutions, empires, inventions' },
    { id: 'xxe', nom: 'Le XXe siècle', bornes: 'depuis 1914', accroche: 'Guerres mondiales, exils, icônes' }
  ];
  const nomEpoque = (id) => (EPOQUES.find((e) => e.id === id) || {}).nom || '';
  const RUB = {
    actualites: { nom: 'Actualités', tous: 'Toutes les actualités', vide: 'Les premiers articles arrivent bientôt.', image: 'assets/actualites-une.webp', liste: 'Les dernières actualités', cherche: 'Chercher une actualité', ph: 'Un pays, un sujet…', aucun: 'Aucune actualité ne correspond.', docs: 'Les documents consultés', date: true },
    politique: { nom: 'Politique', tous: 'Toutes les idées politiques', vide: 'Les premiers dossiers arrivent bientôt.', image: null, liste: 'Les autres dossiers', cherche: 'Chercher une idée politique', ph: 'Une idée, un penseur, un pays…', aucun: 'Aucun dossier ne correspond.', docs: 'Les textes et études consultés', date: false },
    mythes: { nom: 'Mythes et légendes', tous: 'Tous les mythes et légendes', vide: 'Les premiers récits arrivent bientôt.', image: null, liste: 'D’autres mythes et légendes', cherche: 'Chercher un mythe ou une légende', ph: 'Un dieu, un héros, un lieu…', aucun: 'Aucun récit ne correspond.', docs: 'Les textes anciens et les études consultés', date: false },
    personnages: { nom: 'Les Personnages marquants', tous: 'Tous les personnages', vide: 'Les premières biographies arrivent bientôt.', cherche: 'Chercher un personnage', ph: 'Un nom, une époque…', aucun: 'Aucun personnage ne correspond.', docs: 'Les documents et études consultés', date: false },
    science: { nom: 'Science', tous: 'Tous les articles de science', vide: 'Les premiers articles de science arrivent bientôt.', liste: 'Les autres articles', cherche: 'Chercher un sujet scientifique', ph: 'Un sujet, une expérience…', aucun: 'Aucun article de science ne correspond.', docs: 'Les études et sources consultées', date: true, calendrier: false },
    divers: { nom: 'Divers', tous: 'Tous les dossiers', vide: 'Les premiers dossiers arrivent bientôt.', liste: 'Les autres dossiers', cherche: 'Chercher un dossier', ph: 'Un sujet, un événement…', aucun: 'Aucun dossier ne correspond.', docs: 'Sources du dossier', date: false }
  };
  const D = {
    index: null,
    indexErreur: false,
    articles: Object.create(null),
    rub: Object.fromEntries(Object.keys(RUB).map((k) => [k, { index: null, erreur: false, articles: Object.create(null) }]))
  };
  const main = document.getElementById('contenu');
  const formatDate = new Intl.DateTimeFormat('fr-CA', { dateStyle: 'long', timeZone: 'UTC' });
  const dateTexte = (iso) => formatDate.format(new Date(iso));
  const lienRecit = (id, rub) => (rub ? '#/' + rub + '/a/' : '#/a/') + id;
  const cleLecture = (id, rub) => rub ? rub + ':' + id : id;

  /* ---------- outils ---------- */
  function h(tag, attrs, ...enfants) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const e of enfants.flat(9)) if (e != null && e !== false) el.append(e.nodeType ? e : String(e));
    return el;
  }
  const urlSure = (u) => typeof u === 'string' && /^https?:\/\//.test(u);
  const imageSure = (u) => urlSure(u) || /^data\/(?:histoire|actualites|politique|mythes|personnages|science|divers)\/images\/[a-z0-9-]+\.(jpe?g|png|webp)$/.test(u || '');
  const fond = (u) => (u === 'assets/actualites-une.webp' || imageSure(u) ? { backgroundImage: `url("${u.replace(/"/g, '%22')}")` } : null);
  const annee = (a) => (typeof a !== 'number' ? '' : a < 0 ? `${-a} av. J.-C.` : String(a));
  const melange = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  function avis(t) {
    const a = document.getElementById('avis');
    a.textContent = t;
    a.classList.add('vu');
    clearTimeout(avis.t);
    avis.t = setTimeout(() => a.classList.remove('vu'), 2200);
  }
  async function lireJson(u, options) {
    const r = await fetch(u + '?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store', ...options });
    if (!r.ok) throw new Error('réponse ' + r.status);
    return r.json();
  }
  function copier(texte) {
    let ok = false;
    try {
      const z = h('textarea', { readonly: true, style: { position: 'fixed', top: '0', opacity: '0', fontSize: '16px' } });
      z.value = texte;
      document.body.append(z);
      z.select();
      z.setSelectionRange(0, texte.length);
      ok = document.execCommand('copy');
      z.remove();
    } catch { ok = false; }
    if (ok) return Promise.resolve(true);
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texte).then(() => true, () => false);
    window.prompt('Copiez ce texte :', texte);
    return Promise.resolve(false);
  }

  /* ---------- mémoire de lecture (dans ce navigateur seulement) ---------- */
  const M = {
    lire() { try { return JSON.parse(localStorage.getItem('sde-lecture') || '{}'); } catch { return {}; } },
    ecrire(m) { try { localStorage.setItem('sde-lecture', JSON.stringify(m)); } catch { /* navigation privée */ } },
    progres(id, p) {
      const m = M.lire();
      const e = m[id] || {};
      e.p = Math.max(e.p || 0, Math.round(p));
      e.t = Date.now();
      if (e.p >= 92) e.lu = true;
      m[id] = e;
      M.ecrire(m);
    },
    estLu: (id) => !!(M.lire()[id] || {}).lu,
    enCours() {
      const m = M.lire();
      return Object.entries(m).filter(([, e]) => !e.lu && e.p >= 8).sort((a, b) => b[1].t - a[1].t).map(([id, e]) => ({ id, p: e.p }));
    },
    nbLus: () => Object.entries(M.lire()).filter(([id, e]) => e.lu && !id.includes(':')).length
  };

  /* ---------- thème ---------- */
  const themeSauve = localStorage.getItem('sde-theme');
  if (themeSauve) document.documentElement.dataset.theme = themeSauve;
  else if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'sombre';
  document.getElementById('theme').onclick = () => {
    const t = document.documentElement.dataset.theme === 'sombre' ? 'clair' : 'sombre';
    document.documentElement.dataset.theme = t;
    localStorage.setItem('sde-theme', t);
  };

  /* ---------- composants ---------- */
  function carteEditoriale({ href, visuel, surtitre, titre, resume, meta, lu, grande, titreBalise = 'h3' }) {
    return h('a', { class: 'carte' + (grande ? ' grande' : ''), href },
      lu ? h('span', { class: 'lu' }, '✓ Lu') : null,
      visuel,
      h('div', { class: 'carte-corps' },
        h('span', { class: 'surtitre' }, surtitre),
        h(titreBalise, { dir: 'auto' }, titre),
        resume ? h('p', { dir: 'auto' }, resume) : null,
        h('span', { class: 'meta' }, meta)));
  }

  function carte(e, grande, actualite = false, titreBalise) {
    return carteEditoriale({
      href: lienRecit(e.id, actualite), grande, titreBalise, lu: M.estLu(cleLecture(e.id, actualite)),
      visuel: e.image ? h('div', { class: 'carte-img' + (actualite === 'personnages' ? ' portrait' : ''), style: fond(e.image), 'aria-hidden': 'true' }) : h('div', { class: 'carte-img sans', 'aria-hidden': 'true' }, '❦'),
      surtitre: actualite ? [e.rubrique, RUB[actualite].date ? dateTexte(e.date) : null].filter(Boolean).join(' · ') : [nomEpoque(e.epoque), annee(e.annee)].filter(Boolean).join(' · '),
      titre: e.titre, resume: e.chapeau, meta: `${e.minutes} min de lecture`
    });
  }

  function couverture({ visuel, surtitre, titre, resume, actions }) {
    return h('section', { class: 'une' }, visuel,
      h('div', { class: 'une-texte' },
        h('span', { class: 'surtitre' }, surtitre),
        h('h1', { dir: 'auto' }, titre),
        resume ? h('p', { dir: 'auto' }, resume) : null,
        actions ? h('div', { class: 'une-actions' }, actions) : null));
  }

  function enteteLecture({ visuel, surtitre, titre, meta, lien }) {
    return h('header', { class: 'art-une' + (visuel ? '' : ' sans-image') }, visuel,
      h('div', { class: 'art-tete' }, surtitre, h('h1', { dir: 'auto' }, titre), h('span', { class: 'meta' }, meta),
        lien ? h('button', { class: 'partage', type: 'button', onclick: () => copierLien(lien) }, 'Copier le lien') : null));
  }
  // Adresse partageable : une vraie page par article, avec son aperçu (titre, résumé, image).
  const lienPartage = (id, rub) => new URL((rub ? rub + '/' : '') + 'a/' + id + '/', location.href.split('#')[0]).href;
  function copierLien(url) {
    const ok = () => avis('Lien copié');
    const repli = () => {
      const z = h('textarea', { readonly: '', style: { position: 'fixed', top: '-1000px' } });
      z.value = url;
      document.body.append(z);
      z.select();
      let fait = false;
      try { fait = document.execCommand('copy'); } catch (e) { fait = false; }
      z.remove();
      if (fait) ok(); else window.prompt('Copiez ce lien :', url);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(ok, repli);
    else repli();
  }
  function teteSection(titre, lien, texteLien) {
    return h('div', { class: 'section-tete' }, h('h2', null, titre), lien ? h('a', { href: lien }, texteLien) : null);
  }
  const imageEpoque = (id) => (D.index.find((e) => e.epoque === id && e.image) || {}).image;

  /* ---------- pages ---------- */
  function accueil() {
    const l = D.index;
    const une = l[0];
    const enCours = M.enCours().map((x) => ({ ...x, a: l.find((e) => e.id === x.id) })).filter((x) => x.a);
    const recents = l.slice(1, 10);
    const parAnnee = l.filter((e) => typeof e.annee === 'number').slice().sort((a, b) => a.annee - b.annee);
    return [
      couverture({
        visuel: h('div', { class: 'une-img', style: fond(une.image), 'aria-hidden': 'true' }),
        surtitre: 'À la une · ' + [nomEpoque(une.epoque), annee(une.annee)].filter(Boolean).join(' · '),
        titre: une.titre, resume: une.chapeau,
        actions: [
            h('a', { class: 'bouton', href: '#/a/' + une.id }, 'Lire l’histoire →'),
            h('a', { class: 'bouton clair', href: '#/hasard' }, 'Une histoire au hasard'),
            h('span', { class: 'meta' }, `${une.minutes} min de lecture`)
        ]
      }),
      enCours.length
        ? h('div', { class: 'bloc section' }, teteSection('Reprendre votre lecture'),
            h('div', { class: 'grille' }, enCours.slice(0, 3).map((x) => h('a', { class: 'reprendre', href: '#/a/' + x.id },
              x.a.image ? h('img', { src: x.a.image, alt: '', loading: 'lazy' }) : null,
              h('div', { style: { flex: '1' } }, h('strong', null, x.a.titre), h('span', { class: 'meta' }, `Lu à ${x.p} %`), h('div', { class: 'jauge' }, h('span', { style: { width: x.p + '%' } })))))))
        : null,
      h('div', { class: 'bloc section' }, teteSection('Les dernières histoires', '#/epoques', 'Toutes les histoires →'),
        h('div', { class: 'grille' }, recents.map((e, i) => carte(e, i === 0)))),
      h('div', { class: 'bloc section' }, teteSection('Voyager par époque', '#/epoques', 'Explorer →'),
        h('div', { class: 'epoques' }, EPOQUES.map((ep) => {
          const n = l.filter((e) => e.epoque === ep.id).length;
          return h('a', { class: 'epoque', href: '#/epoques/' + ep.id, style: fond(imageEpoque(ep.id)) },
            h('span', null, ep.bornes), h('strong', null, ep.nom), h('span', null, n ? `${n} histoire${n > 1 ? 's' : ''} · ${ep.accroche}` : 'Bientôt'));
        }))),
      h('div', { class: 'bloc section' },
        h('div', { class: 'hasard' },
          h('div', null, h('h2', null, 'Laissez le hasard choisir'), h('p', null, `${l.length} histoires, d’un rhinocéros venu d’Inde à un président tombé d’un train. Vous en avez lu ${M.nbLus()}.`)),
          h('a', { class: 'bouton', href: '#/hasard' }, 'Surprenez-moi ⟳'))),
      h('div', { class: 'bloc section' }, teteSection('Le fil du temps', '#/frise', 'Voir la frise →'),
        h('div', { class: 'mini-frise' }, parAnnee.map((e) => h('a', { href: '#/a/' + e.id }, h('b', null, annee(e.annee)), h('span', null, e.titre)))))
    ];
  }

  function epoques(choix) {
    const l = choix ? D.index.filter((e) => e.epoque === choix) : D.index;
    const ep = EPOQUES.find((e) => e.id === choix);
    return h('div', { class: 'bloc', style: { paddingTop: '40px' } },
      h('span', { class: 'surtitre' }, ep ? ep.bornes : 'Toutes les époques'),
      h('h1', { style: { font: '600 44px/1.1 var(--serif)', margin: '6px 0 18px' } }, ep ? ep.nom : 'Toutes les histoires'),
      h('div', { class: 'filtre-epoques' },
        h('a', { href: '#/epoques', class: !choix ? 'actif' : null }, `Toutes (${D.index.length})`),
        EPOQUES.map((e) => h('a', { href: '#/epoques/' + e.id, class: choix === e.id ? 'actif' : null }, `${e.nom} (${D.index.filter((x) => x.epoque === e.id).length})`))),
      l.length ? h('div', { class: 'grille' }, l.map((e) => carte(e))) : h('p', { class: 'compteur' }, 'Les premières histoires de cette époque arrivent bientôt.'));
  }

  function frise() {
    const l = D.index.filter((e) => typeof e.annee === 'number').slice().sort((a, b) => a.annee - b.annee);
    const items = [];
    let ep = null;
    for (const e of l) {
      if (e.epoque !== ep) { ep = e.epoque; items.push(h('div', { class: 'frise-epoque' }, nomEpoque(ep))); }
      items.push(h('a', { class: 'frise-item', href: '#/a/' + e.id }, h('span', { class: 'frise-annee' }, annee(e.annee)),
        h('div', null, h('strong', null, e.titre), h('span', { class: 'meta' }, `${e.minutes} min${M.estLu(e.id) ? ' · ✓ lu' : ''}`))));
    }
    return h('div', { class: 'page', style: { maxWidth: '860px' } }, h('span', { class: 'surtitre' }, 'Frise chronologique'),
      h('h1', null, 'Toutes nos histoires, dans l’ordre du temps'), h('div', { class: 'frise' }, items));
  }



  function suggestions(a, index, actualite) {
    const l = index.filter((e) => e.id !== a.id);
    const non = l.filter((e) => !M.estLu(cleLecture(e.id, actualite)));
    const base = non.length >= 3 ? non : l;
    const meme = melange(base.filter((e) => actualite ? e.rubrique === a.rubrique : e.epoque === a.epoque)).slice(0, 2);
    const autres = melange(base.filter((e) => !meme.includes(e))).slice(0, 3 - meme.length);
    return [...meme, ...autres];
  }

  // Un paragraphe peut contenir un tableau (lignes « | a | b | ») ou une liste (lignes « – … »).
  function bloc(p) {
    const lignes = String(p).split('\n');
    const morceaux = [];
    let i = 0;
    const cellules = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    while (i < lignes.length) {
      const l = lignes[i];
      if (/^\s*\|/.test(l)) {
        const t = [];
        while (i < lignes.length && /^\s*\|/.test(lignes[i])) t.push(lignes[i++]);
        const rangs = t.filter((x) => !/^\s*\|[\s:|-]+\|?\s*$/.test(x)).map(cellules);
        const [tete, ...corps] = rangs;
        const num = (c) => /^[−+-]?[\d\s\u202f\u00a0]+([,.]\d+)?\s*(%|€|\$|Md€|G\$|M\$|M€)?$/.test(c);
        morceaux.push(h('div', { class: 'tableau' }, h('table', null,
          h('thead', null, h('tr', null, tete.map((c) => h('th', null, c)))),
          h('tbody', null, corps.map((r) => h('tr', null, r.map((c, k) => h('td', { class: k && num(c) ? 'num' : null }, c))))))));
      } else if (/^\s*[–-]\s/.test(l)) {
        const t = [];
        while (i < lignes.length && /^\s*[–-]\s/.test(lignes[i])) t.push(lignes[i++].replace(/^\s*[–-]\s/, ''));
        morceaux.push(h('ul', { class: 'liste' }, t.map((x) => h('li', null, x))));
      } else {
        const t = [];
        while (i < lignes.length && !/^\s*\|/.test(lignes[i]) && !/^\s*[–-]\s/.test(lignes[i])) t.push(lignes[i++]);
        const txt = t.join(' ').trim();
        if (txt) morceaux.push(h('p', null, txt));
      }
    }
    return morceaux;
  }

  // Un point inconnu : texte simple, ou question suivie de sa réponse, dont la nature est toujours dite.
  function inconnu(x) {
    if (!x || typeof x !== 'object') return h('li', null, x);
    const etiquette = x.nature === 'source' ? 'Ce qu’on sait aujourd’hui : ' : 'L’explication la plus probable : ';
    return h('li', null, h('span', { class: 'question' }, x.question), x.reponse ? h('p', { class: 'reponse' }, h('strong', null, etiquette), x.reponse) : null);
  }
  // Hauteur de la barre du haut, qui reste fixe : un titre ne doit jamais passer dessous.
  const hauteurTete = () => (document.querySelector('header.tete') || { offsetHeight: 0 }).offsetHeight;
  // Fait défiler jusqu'au titre de la section, juste sous la barre du haut.
  function allerA(idSection) {
    const s = document.getElementById(idSection);
    if (!s) return;
    const cible = s.querySelector('h2') || s;
    scrollTo({ top: Math.max(0, cible.getBoundingClientRect().top + scrollY - hauteurTete() - 16), behavior: 'smooth' });
  }
  function listeArchive(archive, retour) {
    const annees = archive.annees;
    const filtre = h('input', { type: 'search', id: 'filtre-archive', placeholder: '1921, Ohio, Bess Myerson…' });
    const aucun = h('p', { hidden: true, role: 'status' }, 'Aucune année ne correspond.');
    const groupes = new Map();
    for (const a of annees) {
      const decade = Math.floor(a.annee / 10) * 10;
      if (!groupes.has(decade)) groupes.set(decade, []);
      const photo = a.image;
      const titre = a.nom || 'Sans titre décerné';
      const lien = h('a', { href: retour + '/' + a.annee, class: 'annee-archive' },
        photo && imageSure(photo.url) ? h('img', { loading: 'lazy', decoding: 'async', src: photo.url, alt: '' }) : null,
        h('span', null, h('strong', null, String(a.annee)), h('span', null, titre),
          a.representation ? h('small', null, a.representation) : null));
      const sujets = (a.recitConcours || []).flatMap(s => [s.titre, ...s.paragraphes]);
      const candidates = (a.candidates || []).flatMap(c => [c.nom, c.representation]);
      groupes.get(decade).push({ lien, recherche: simple([a.annee, a.nom, a.representation, a.succession?.nom, a.texte, ...sujets, ...candidates].filter(Boolean).join(' ')) });
    }
    const sections = [...groupes].map(([decade, cartes]) => ({
      cartes, bloc: h('section', { class: 'decennie-archive' }, h('h3', null, 'Années ' + decade),
        h('div', { class: 'grille-archive' }, cartes.map(carte => carte.lien)))
    }));
    filtre.addEventListener('input', () => {
      const q = simple(filtre.value).trim();
      for (const { cartes, bloc } of sections) {
        for (const { lien, recherche } of cartes) lien.hidden = !recherche.includes(q);
        bloc.hidden = cartes.every(({ lien }) => lien.hidden);
      }
      aucun.hidden = sections.some(({ bloc }) => !bloc.hidden);
    });
    return h('section', { id: 'chronologie', class: 'archive-editoriale' },
      h('h2', null, 'Les éditions année par année'),
      h('p', null, archive.intro),
      h('label', { for: 'filtre-archive' }, 'Filtrer par année, candidate, État ou événement'), filtre,
      aucun, sections.map(({ bloc }) => bloc));
  }

  function ficheArchive(a, actualite, cle) {
    const retour = lienRecit(a.id, actualite);
    const ligne = a.archive?.annees || [];
    const pos = ligne.findIndex(e => String(e.annee) === cle);
    const chronologie = retour + '/chronologie';
    if (pos < 0) return h('div', { class: 'page' }, h('h1', null, 'Année introuvable'), h('a', { href: chronologie }, 'Retour à la chronologie'));
    const e = ligne[pos];
    const titre = (a.archive.label || a.titre) + ' ' + e.annee;
    document.title = titre + ' — Source d’époque';
    const champs = [
      ['Couronnement', e.couronnement ? dateTexte(e.couronnement) : null],
      ['Lieu de la finale', e.lieu], ['État ou district représenté', e.representation], ['Ville associée', e.ville],
      ['Âge au couronnement', e.age ? e.age + ' ans' : null], ['Talent présenté', e.talent],
      ['Nombre de candidates', e.participantes], ['Présentation', e.presentateurs], ['Diffusion', e.diffuseur],
      ['Première dauphine', e.premiereDauphine], ['Deuxième dauphine', e.deuxiemeDauphine],
      ['Troisième dauphine', e.troisiemeDauphine], ['Quatrième dauphine', e.quatriemeDauphine]
    ].filter(([, valeur]) => valeur);
    const liens = (e.sources || []).filter(x => urlSure(x.url));
    const portrait = (img, nom) => img && imageSure(img.url) ? h('figure', null,
      h('img', { src: img.url, alt: img.alt || nom || titre, loading: 'lazy', decoding: 'async' }),
      h('figcaption', { class: 'meta' }, [
        img.legende ? [h('strong', { class: 'legende-archive' }, img.legende), ' '] : null,
        urlSure(img.page) ? h('a', { href: img.page, rel: 'noopener noreferrer' }, img.credit || 'Source de la photo') : img.credit,
        img.licence ? ' · ' : null,
        urlSure(img.licenceUrl) ? h('a', { href: img.licenceUrl, rel: 'noopener noreferrer' }, img.licence) : img.licence
      ])) : null;
    return h('div', { class: 'page fiche-archive' },
      h('a', { href: chronologie, class: 'surtitre' }, '← Retour à la chronologie'),
      h('h1', null, titre),
      h('p', { class: 'fiche-archive-nom' }, e.nom || 'Sans titre décerné'),
      h('button', { class: 'partage', type: 'button', onclick: () => copierLien(lienPartage(a.id, actualite) + e.annee + '/') }, 'Copier le lien de cette édition'),
      h('div', { class: 'fiche-archive-grille' },
        portrait(e.image, e.nom),
        h('div', { class: 'texte' },
          champs.length ? h('dl', { class: 'reperes-archive' }, champs.map(([label, valeur]) => [h('dt', null, label), h('dd', null, valeur)])) : null,
          e.texte ? h('p', null, e.texte) : null,
          (e.recitConcours || []).map(s => h('section', null, h('h2', null, s.titre),
            s.paragraphes.map(texte => h('p', null, texte)))),
          e.succession ? h('section', null, h('h2', null, e.succession.nom), h('p', null, e.succession.texte),
            portrait(e.succession.image, e.succession.nom)) : null,
          e.finalistes?.length ? h('section', null, h('h2', null, 'La sélection en finale'), h('dl', { class: 'reperes-archive' },
            e.finalistes.map(({ rang, noms }) => [h('dt', null, rang), h('dd', null, noms.join(' · '))]))) : null,
          e.distinctions?.length ? h('section', null, h('h2', null, 'Les prix de l’édition'), h('dl', { class: 'reperes-archive' },
            e.distinctions.map(({ prix, noms }) => [h('dt', null, prix), h('dd', null, noms.join(' · '))]))) : null)),
      e.galerie?.length ? h('section', { class: 'galerie-archive' }, h('h2', null, 'Photographies et documents'),
        h('div', { class: 'grille-archive' }, e.galerie.map(img => portrait(img)))) : null,
      e.candidates?.length ? h('details', { class: 'candidates-archive' },
        h('summary', null, 'Les candidates recensées (' + e.candidates.length + ')'),
        h('div', { class: 'table-archive', tabindex: '0', role: 'region', 'aria-label': 'Tableau des candidates' },
          h('table', { 'aria-label': 'Candidates à ' + titre },
            h('thead', null, h('tr', null, ['Représentation', 'Candidate', 'Ville', 'Âge', 'Talent', 'Classement'].map(label => h('th', { scope: 'col' }, label)))),
            h('tbody', null, e.candidates.map(c => h('tr', null, [c.representation, c.nom, c.ville, c.age, c.talent, c.rang].map(champ => h('td', null, champ || '—')))))))) : null,
      e.archivesLiees?.length ? h('section', { class: 'liens-archive' }, h('h2', null, 'À voir dans les archives'),
        h('ul', null, e.archivesLiees.filter(x => urlSure(x.url)).map(x => h('li', null, h('a', { href: x.url, rel: 'noopener noreferrer' }, x.titre))))) : null,
      liens.length ? h('section', { class: 'liens-archive' }, h('h2', null, 'Sources'), h('ul', null,
        liens.map(x => h('li', null, h('a', { href: x.url, rel: 'noopener noreferrer' }, x.titre))))) : null,
      h('nav', { class: 'suite-temps', 'aria-label': 'Années voisines' },
        ligne[pos - 1] ? h('a', { href: retour + '/' + ligne[pos - 1].annee }, '← ' + ligne[pos - 1].annee) : h('span'),
        ligne[pos + 1] ? h('a', { href: retour + '/' + ligne[pos + 1].annee }, ligne[pos + 1].annee + ' →') : h('span')));
  }

  function article(id, actualite = false, sousPage = '') {
    const index = actualite ? D.rub[actualite].index || [] : D.index;
    const articles = actualite ? D.rub[actualite].articles : D.articles;
    const e = index.find((x) => x.id === id);
    const a = articles[id];
    const label = actualite === 'personnages' ? 'la biographie' : actualite ? 'l’article' : 'l’histoire';
    if (a === false || !/^[a-z0-9-]+$/.test(id)) {
      return h('div', { class: 'page' }, h('p', null, actualite ? 'Article introuvable.' : 'Histoire introuvable.'),
        h('a', { href: actualite ? '#/' + actualite : '#/epoques' }, actualite ? RUB[actualite].tous : 'Toutes les histoires'));
    }
    if (!a) {
      if (a === undefined) {
        articles[id] = null;
        lireJson('data/' + (actualite || 'histoire') + '/' + id + '.json')
          .then((x) => { articles[id] = x?.titre && Array.isArray(x.sections) ? x : false; }, () => { articles[id] = false; })
          .then(() => {
            const href = lienRecit(id, actualite);
            if (location.hash === href || (actualite === 'divers' && location.hash.startsWith(href + '/'))) rendre();
          });
      }
      return h('p', { class: 'chargement', role: 'status' }, 'Chargement de ' + label + '…');
    }
    if (actualite === 'divers' && sousPage && sousPage !== 'chronologie') return ficheArchive(a, actualite, sousPage);
    document.title = a.titre + ' — Source d’époque';
    const ep = (e && e.epoque) || '';
    const secs = a.sections || [];
    const finale = secs.findIndex((s) => /comment on le sait/i.test(s.titre));
    const recit = finale >= 0 ? secs.slice(0, finale) : secs;
    const sources = finale >= 0 ? secs.slice(finale) : [];
    const ancre = (i) => 'p' + (i + 1);
    const chronologie = actualite === 'personnages' ? index : actualite ? index.slice().reverse() : index.filter((x) => typeof x.annee === 'number').sort((x, y) => x.annee - y.annee);
    const pos = chronologie.findIndex((x) => x.id === id);
    const avant = pos > 0 ? chronologie[pos - 1] : null;
    const apres = pos >= 0 ? chronologie[pos + 1] : null;
    const img = a.image && imageSure(a.image.url) ? a.image : null;
    const minutes = e ? e.minutes : Math.max(1, Math.round(secs.flatMap((s) => s.paragraphes || []).join(' ').trim().split(/\s+/).length / 230));
    const documents = (a.documents || []).length;

    return [
      enteteLecture({
        visuel: img ? h('div', { class: 'une-img' + (actualite === 'personnages' ? ' portrait' : ''), style: fond(img.url), role: 'img', 'aria-label': img.alt || '' }) : null,
        surtitre: h('a', { class: 'surtitre', href: actualite ? '#/' + actualite : ep ? '#/epoques/' + ep : '#/epoques', style: { textDecoration: 'none' } },
          (actualite ? [a.rubrique, RUB[actualite].date && a.date ? dateTexte(a.date) : null] : [nomEpoque(ep), annee(a.annee)]).filter(Boolean).join(' · ')),
        titre: a.titre, lien: lienPartage(id, actualite), meta: `${minutes} min de lecture · ${documents} ${actualite ? (documents === 1 ? 'document' : 'documents') : 'documents d’époque'}`
      }),
      img ? h('p', { class: 'credit' }, [img.alt, img.credit].filter(Boolean).join(' — '),
        img.licence ? ' — ' : null,
        urlSure(img.licenceUrl) ? h('a', { href: img.licenceUrl, rel: 'noopener noreferrer' }, img.licence) : img.licence) : null,
      h('div', { class: 'art-corps' },
        h('article', { class: 'texte' },
          a.archive?.annees?.length ? h('p', null, h('a', { href: '#chronologie', onclick: (ev) => { ev.preventDefault(); allerA('chronologie'); } }, 'Explorer les éditions année par année ↓')) : null,
          recit.map((s, i) => h('section', { id: ancre(i) }, h('h2', null, s.titre), (s.paragraphes || []).map(bloc))),
          a.archive?.annees?.length ? listeArchive(a.archive, lienRecit(id, actualite)) : null,
          (a.voirAussi || []).filter((v) => /^#\/[a-z0-9/-]+$/.test(v.href || '')).map((v) => h('p', { class: 'voir-aussi' }, h('a', { href: v.href }, v.titre + ' →'))),
          h('div', { class: 'ornement', 'aria-hidden': 'true' }, '❦ ❦ ❦'),
          sources.length || (a.documents || []).length
            ? h('aside', { class: 'sources', id: 'sources' },
                sources.map((s) => [h('h2', null, s.titre), (s.paragraphes || []).map(bloc)]),
                !sources.length ? h('h2', null, 'Comment on le sait') : null,
                (a.documents || []).length ? [h('p', null, h('strong', null, actualite ? RUB[actualite].docs : 'Les documents d’époque lus')),
                  h('ul', null, a.documents.map((d) => h('li', null, urlSure(d.url) ? h('a', { href: d.url, target: '_blank', rel: 'noopener noreferrer' }, d.titre) : d.titre,
                    ' — ', [d.auteur, d.date, d.bibliotheque, d.cote].filter(Boolean).join(' · '))))] : null,
                (a.inconnus || []).length ? h('details', null, h('summary', null, a.inconnus.some((x) => x && typeof x === 'object') ? 'Ce que les documents ne disent pas, et ce qu’on peut en conclure' : 'Ce que les documents ne disent pas'), h('ul', { class: 'inconnus' }, a.inconnus.map(inconnu))) : null)
            : null),
        h('nav', { class: 'sommaire', 'aria-label': 'Sommaire' }, h('strong', null, actualite ? 'Dans cet article' : 'Dans cette histoire'),
          recit.map((s, i) => h('a', { href: '#' + ancre(i), 'data-ancre': ancre(i), onclick: (ev) => { ev.preventDefault(); allerA(ancre(i)); } }, s.titre)),
          a.archive?.annees?.length ? h('a', { href: '#chronologie', 'data-ancre': 'chronologie', onclick: (ev) => { ev.preventDefault(); allerA('chronologie'); } }, 'Éditions année par année') : null,
          h('a', { href: '#sources', onclick: (ev) => { ev.preventDefault(); const s = document.getElementById('sources'); if (s) s.scrollIntoView({ behavior: 'smooth' }); } }, 'Comment on le sait'),
          h('p', { class: 'temps', id: 'temps-restant' }, `${minutes} min de lecture`))),
      h('div', { class: 'fin' },
        h('img', { class: 'sceau-fin', src: 'assets/plume.svg', alt: '' }),
        h('h2', null, 'Et ensuite ?'),
        h('p', { class: 'meta' }, actualite ? h('a', { href: '#/' + actualite }, RUB[actualite].tous) : 'D’autres histoires pour continuer le voyage.')),
      h('div', { class: 'bloc section', style: { marginTop: '24px' } },
        h('div', { class: 'grille' }, suggestions(a, index, actualite).map((x) => carte(x, false, actualite))),
        avant || apres ? h('div', { class: 'suite-temps', style: { marginTop: '28px' } },
          avant ? h('a', { href: lienRecit(avant.id, actualite) }, h('small', null, actualite ? '← Précédent' : '← Avant, en ' + annee(avant.annee)), h('strong', null, avant.titre)) : h('span'),
          apres ? h('a', { href: lienRecit(apres.id, actualite) }, h('small', null, actualite ? 'Suivant →' : 'Après, en ' + annee(apres.annee) + ' →'), h('strong', null, apres.titre)) : h('span')) : null),
    ];
  }

  /* ---------- suivi de lecture ---------- */
  let suivi = null;
  function suivreLecture(id, total, fin) {
    const barre = document.getElementById('progression');
    const art = main.querySelector('.texte');
    const liens = [...main.querySelectorAll('.sommaire a[data-ancre]')];
    const temps = document.getElementById('temps-restant');
    let dernierActif = null;
    const maj = () => {
      if (!art) return;
      const r = art.getBoundingClientRect();
      const p = Math.min(100, Math.max(0, ((innerHeight - r.top) / r.height) * 100));
      barre.style.width = p + '%';
      if (id && p > 3) M.progres(id, p);
      if (temps) temps.textContent = p >= 98 ? fin : `Encore ${Math.max(1, Math.round(total * (1 - p / 100)))} min`;
      let actif = null;
      const seuil = hauteurTete() + 40;
      for (const l of liens) { const s = document.getElementById(l.dataset.ancre); const t = s && (s.querySelector('h2') || s); if (t && t.getBoundingClientRect().top <= seuil) actif = l; }
      if (actif !== dernierActif) {
        liens.forEach((l) => l.classList.toggle('actif', l === actif));
        dernierActif = actif;
        const som = actif && actif.closest('.sommaire');
        if (som && som.scrollHeight > som.clientHeight) {
          const haut = actif.getBoundingClientRect().top - som.getBoundingClientRect().top + som.scrollTop;
          if (haut < som.scrollTop + 40 || haut > som.scrollTop + som.clientHeight - 80) som.scrollTo({ top: Math.max(0, haut - som.clientHeight / 3), behavior: 'smooth' });
        }
      }
    };
    let attente = false;
    suivi = () => { if (!attente) { attente = true; requestAnimationFrame(() => { attente = false; maj(); }); } };
    addEventListener('scroll', suivi, { passive: true });
    maj();
  }

  /* ---------- actualités ---------- */
  /* ---------- calendrier des actualités ---------- */
  const isoJour = (d) => d.toISOString().slice(0, 10);
  const plusJours = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return isoJour(d); };
  const lundiDe = (iso) => { const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z'); return plusJours(isoJour(d), -((d.getUTCDay() + 6) % 7)); };
  const fJour = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const fCourt = new Intl.DateTimeFormat('fr-CA', { weekday: 'short', timeZone: 'UTC' });
  const fMois = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const fAn = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dt = (iso) => new Date(iso + 'T00:00:00Z');
  const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const isoValide = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && !isNaN(dt(x));

  function calendrier(k, l, r) {
    const jour = r[1] === 'j' && isoValide(r[2]) ? r[2] : null;
    const semaine = jour ? lundiDe(jour) : r[1] === 's' && isoValide(r[2]) ? lundiDe(r[2]) : lundiDe(l[0].date);
    const fin = plusJours(semaine, 6);
    const semaines = [...new Set(l.map((e) => lundiDe(e.date)))].sort();
    const avant = semaines.filter((x) => x < semaine).pop();
    const apres = semaines.find((x) => x > semaine);
    const deLaSemaine = l.filter((e) => lundiDe(e.date) === semaine);
    const jours = Array.from({ length: 7 }, (_, i) => plusJours(semaine, i));
    const nb = (j) => deLaSemaine.filter((e) => e.date.slice(0, 10) === j).length;
    const titreSemaine = 'Semaine du ' + fMois.format(dt(semaine)) + ' au ' + fAn.format(dt(fin));
    const bandeau = h('nav', { class: 'calendrier', 'aria-label': 'Naviguer par semaine et par jour' },
      h('div', { class: 'cal-semaine' },
        avant ? h('a', { class: 'cal-fleche', href: '#/' + k + '/s/' + avant, 'aria-label': 'Semaine précédente' }, '←') : h('span', { class: 'cal-fleche inactif', 'aria-hidden': 'true' }, '←'),
        h('a', { class: 'cal-titre', href: '#/' + k + '/s/' + semaine, 'aria-current': jour ? null : 'page' }, titreSemaine),
        apres ? h('a', { class: 'cal-fleche', href: '#/' + k + '/s/' + apres, 'aria-label': 'Semaine suivante' }, '→') : h('span', { class: 'cal-fleche inactif', 'aria-hidden': 'true' }, '→')),
      h('div', { class: 'cal-jours' }, jours.map((j) => {
        const n = nb(j);
        const contenu = [h('small', null, fCourt.format(dt(j)).replace('.', '')), h('strong', null, String(dt(j).getUTCDate())), h('span', { class: 'cal-nb' }, n ? n + (n > 1 ? ' articles' : ' article') : '—')];
        return n ? h('a', { class: 'cal-jour' + (j === jour ? ' actif' : ''), href: j === jour ? '#/' + k + '/s/' + semaine : '#/' + k + '/j/' + j, 'aria-current': j === jour ? 'date' : null, title: majuscule(fJour.format(dt(j))) }, contenu)
          : h('span', { class: 'cal-jour vide' }, contenu);
      })));
    const groupes = (jour ? [jour] : jours.slice().reverse()).map((j) => [j, deLaSemaine.filter((e) => e.date.slice(0, 10) === j)]).filter(([, x]) => x.length);
    return h('section', { class: 'bloc section', id: 'fil' }, bandeau,
      groupes.length ? groupes.map(([j, x]) => h('div', { class: 'cal-groupe' }, h('h2', { class: 'cal-date' }, majuscule(fJour.format(dt(j)))),
        h('div', { class: 'grille' }, x.map((e) => carte(e, false, k)))))
        : h('p', { class: 'meta' }, 'Aucun article cette semaine.'),
      jour ? h('p', null, h('a', { href: '#/' + k + '/s/' + semaine }, '← Toute la semaine')) : null);
  }

  function rubrique(k, r = []) {
    const c = RUB[k], l = D.rub[k].index;
    const avecCalendrier = c.date && c.calendrier !== false;
    if (!l) return h('p', { class: 'chargement', role: 'status' }, 'Chargement…');
    if (!l.length) return h('div', { class: 'page' }, h('h1', null, c.nom), h('p', null, D.rub[k].erreur ? 'Impossible de charger cette rubrique.' : c.vide));
    if (k === 'personnages') return [
      h('div', { class: 'page-tete' }, h('h1', null, c.nom)),
      h('section', { class: 'bloc section', 'aria-label': 'Biographies' },
        h('div', { class: 'grille' }, l.map((e) => carte(e, false, k, 'h2'))))
    ];
    if (avecCalendrier && r[1]) return [h('div', { class: 'page-tete' }, h('h1', null, c.nom)), calendrier(k, l, r)];
    const [une, ...recents] = l;
    const img = une.image || c.image;
    return [
      couverture({
        visuel: img ? h('div', { class: 'une-img', style: fond(img), 'aria-hidden': 'true' }) : h('div', { class: 'une-img', 'aria-hidden': 'true' }),
        surtitre: [c.nom, 'À la une', une.rubrique].filter(Boolean).join(' · '),
        titre: une.titre, resume: une.chapeau,
        actions: [
          h('a', { class: 'bouton', href: lienRecit(une.id, k) }, 'Lire →'),
          h('span', { class: 'meta' }, [c.date ? dateTexte(une.date) : null, une.minutes + ' min de lecture'].filter(Boolean).join(' · '))
        ]
      }),
      avecCalendrier ? calendrier(k, l, r) : recents.length ? h('section', { class: 'bloc section' },
        teteSection(c.liste),
        h('div', { class: 'grille' }, recents.map((x, i) => carte(x, i === 0, k)))) : null
    ];
  }

  /* ---------- routage ---------- */
  function rendre() {
    if (suivi) { removeEventListener('scroll', suivi); suivi = null; }
    document.getElementById('progression').style.width = '0';
    const r = (location.hash || '#/').slice(1).split('/').filter(Boolean);
    const nouvelles = RUB[r[0]] ? r[0] : null;
    const etiquette = nouvelles ? RUB[nouvelles].cherche : 'Chercher une histoire';
    champ.placeholder = nouvelles ? RUB[nouvelles].ph : 'Une personne, un lieu, un siècle…';
    champ.setAttribute('aria-label', etiquette);
    document.getElementById('chercher-ouvrir').setAttribute('aria-label', etiquette);
    let vue;
    let nav = 'accueil';
    document.title = 'Source d’époque — l’histoire racontée par ses documents';
    if (nouvelles) {
      nav = nouvelles;
      document.title = RUB[nouvelles].nom + ' — Source d’époque';
      vue = r[2] && r[1] === 'a' ? article(r[2], nouvelles, r[3]) : rubrique(nouvelles, r);
    }
    else if (!D.index) vue = h('p', { class: 'chargement' }, 'Chargement des histoires…');
    else if (!D.index.length) vue = h('p', { class: 'chargement' }, D.indexErreur ? 'Impossible de charger les histoires. Réessayez dans un instant.' : 'Les premières histoires arrivent bientôt.');
    else if (r[0] === 'a' && r[1]) { vue = article(r[1]); nav = ''; }
    else if (r[0] === 'epoques') { vue = epoques(r[1]); nav = 'epoques'; }
    else if (r[0] === 'frise') { vue = frise(); nav = 'frise'; }
    else if (r[0] === 'hasard') {
      const non = D.index.filter((e) => !M.estLu(e.id));
      const l = non.length ? non : D.index;
      location.replace('#/a/' + l[Math.floor(Math.random() * l.length)].id);
      return;
    } else vue = accueil();
    main.replaceChildren(...[].concat(vue).filter(Boolean));
    document.querySelectorAll('.menu a').forEach((a) => {
      const actif = a.dataset.nav === nav;
      a.classList.toggle('actif', actif);
      if (actif) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (r[0] === 'a' && D.articles[r[1]]) suivreLecture(r[1], D.index.find((x) => x.id === r[1])?.minutes || 0, 'Histoire terminée ✓');
    const ficheAnnuelle = nouvelles === 'divers' && r[3] && r[3] !== 'chronologie';
    if (nouvelles && !ficheAnnuelle && r[1] === 'a' && D.rub[nouvelles].articles[r[2]]) suivreLecture(cleLecture(r[2], nouvelles), D.rub[nouvelles].index?.find((x) => x.id === r[2])?.minutes || 0, 'Article terminé ✓');
    if (nouvelles === 'divers' && r[3] === 'chronologie') requestAnimationFrame(() => allerA('chronologie'));
  }
  addEventListener('hashchange', () => { rendre(); scrollTo(0, 0); });
  document.querySelector('.evitement').addEventListener('click', (ev) => {
    ev.preventDefault();
    main.focus();
    main.scrollIntoView();
  });

  /* ---------- recherche ---------- */
  const boite = document.getElementById('recherche');
  const champ = document.getElementById('recherche-champ');
  const res = document.getElementById('recherche-res');
  const simple = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function ouvrir() { boite.hidden = false; champ.value = ''; chercher(); champ.focus(); }
  function fermer() { boite.hidden = true; }
  function chercher() {
    const q = simple(champ.value).trim();
    const nouvelles = RUB[location.hash.split('/')[1]] ? location.hash.split('/')[1] : null;
    if (nouvelles) {
      const lignes = (D.rub[nouvelles].index || []).filter((e) => !q || simple([e.titre, e.chapeau, e.rubrique].join(' ')).includes(q)).slice(0, 12);
      res.replaceChildren(...(lignes.length ? lignes.map((e) => h('a', { href: lienRecit(e.id, nouvelles), onclick: fermer },
        h('div', null, e.titre), h('small', null, [e.rubrique, RUB[nouvelles].date ? dateTexte(e.date) : null].filter(Boolean).join(' · '))))
        : [h('p', { class: 'meta' }, RUB[nouvelles].aucun)]));
      return;
    }
    const biographies = q ? (D.rub.personnages.index || []).filter((e) => simple(e.titre + ' ' + e.rubrique).includes(q)) : [];
    const sciences = q ? (D.rub.science.index || []).filter((e) => simple([e.titre, e.chapeau, e.rubrique].join(' ')).includes(q)) : [];
    const dossiers = q ? (D.rub.divers.index || []).filter((e) => simple([e.titre, e.chapeau, e.rubrique].join(' ')).includes(q)) : [];
    const histoires = (D.index || []).filter((e) => !q || simple(e.titre + ' ' + e.chapeau + ' ' + annee(e.annee) + ' ' + nomEpoque(e.epoque)).includes(q));
    const lignes = [
      ...biographies.map((e) => ({ e, rubrique: 'personnages', meta: e.rubrique })),
      ...sciences.map((e) => ({ e, rubrique: 'science', meta: ['Science', e.rubrique].filter(Boolean).join(' · ') })),
      ...dossiers.map((e) => ({ e, rubrique: 'divers', meta: ['Divers', e.rubrique].filter(Boolean).join(' · ') })),
      ...histoires.slice(0, 12).map((e) => ({ e, meta: [nomEpoque(e.epoque), annee(e.annee), e.minutes + ' min'].filter(Boolean).join(' · ') }))
    ].slice(0, 12);
    res.replaceChildren(...(lignes.length ? lignes.map(({ e, rubrique, meta }) =>
      h('a', { href: lienRecit(e.id, rubrique), onclick: fermer }, h('div', null, e.titre), h('small', null, meta)))
      : [h('p', { class: 'meta' }, 'Aucun résultat pour cette recherche.')]));
  }
  document.getElementById('chercher-ouvrir').onclick = ouvrir;
  document.getElementById('chercher-fermer').onclick = fermer;
  boite.addEventListener('click', (ev) => { if (ev.target === boite) fermer(); });
  champ.addEventListener('input', chercher);
  addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !boite.hidden) fermer();
    if (ev.key === '/' && boite.hidden && !/input|textarea/i.test(document.activeElement.tagName)) { ev.preventDefault(); ouvrir(); }
  });

  /* ---------- démarrage ---------- */
  rendre();
  lireJson('data/histoire/index.json').then((l) => { D.index = l; }, () => { D.index = []; D.indexErreur = true; }).then(() => {
    if (!RUB[location.hash.split('/')[1]]) rendre();
  });
  Object.keys(RUB).forEach((k) => lireJson('data/' + k + '/index.json').then((l) => { D.rub[k].index = k === 'personnages' ? l.slice().sort((a, b) => (a.annee ?? Infinity) - (b.annee ?? Infinity) || a.titre.localeCompare(b.titre, 'fr')) : l; }, () => { D.rub[k].index = []; D.rub[k].erreur = true; }).then(() => {
    if (location.hash.split('/')[1] === k) rendre();
    if (!boite.hidden) chercher();
  }));
})();
