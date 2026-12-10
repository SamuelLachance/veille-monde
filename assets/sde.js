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
  const D = { index: null, indexErreur: false, articles: {} };
  const main = document.getElementById('contenu');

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
  const imageSure = (u) => urlSure(u) || /^data\/histoire\/images\/[a-z0-9-]+\.(jpe?g|png|webp)$/.test(u || '');
  const fond = (u) => (imageSure(u) ? { backgroundImage: `url("${u.replace(/"/g, '%22')}")` } : null);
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
    nbLus: () => Object.values(M.lire()).filter((e) => e.lu).length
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
  function carteEditoriale({ href, visuel, surtitre, titre, resume, meta, lu, grande }) {
    return h('a', { class: 'carte' + (grande ? ' grande' : ''), href },
      lu ? h('span', { class: 'lu' }, '✓ Lu') : null,
      visuel,
      h('div', { class: 'carte-corps' },
        h('span', { class: 'surtitre' }, surtitre),
        h('h3', { dir: 'auto' }, titre),
        resume ? h('p', { dir: 'auto' }, resume) : null,
        h('span', { class: 'meta' }, meta)));
  }

  function carte(e, grande) {
    return carteEditoriale({
      href: '#/a/' + e.id, grande, lu: M.estLu(e.id),
      visuel: e.image ? h('div', { class: 'carte-img', style: fond(e.image), 'aria-hidden': 'true' }) : h('div', { class: 'carte-img sans', 'aria-hidden': 'true' }, '❦'),
      surtitre: [nomEpoque(e.epoque), annee(e.annee)].filter(Boolean).join(' · '),
      titre: e.titre, resume: e.chapeau, meta: `${e.minutes} min de lecture`
    });
  }

  function couverture({ visuel, surtitre, titre, resume, actions, actualite }) {
    return h('section', { class: actualite ? 'une actualites-une' : 'une' }, visuel,
      h('div', { class: 'une-texte' },
        h('span', { class: 'surtitre' }, surtitre),
        h('h1', { dir: 'auto' }, titre),
        resume ? h('p', { dir: 'auto' }, resume) : null,
        actions ? h('div', { class: 'une-actions' }, actions) : null));
  }

  function enteteLecture({ visuel, surtitre, titre, meta, actualite }) {
    return h('header', { class: 'art-une' + (actualite ? ' art-actualite' : '') + (visuel ? '' : ' sans-image') }, visuel,
      h('div', { class: 'art-tete' }, surtitre, h('h1', { dir: 'auto' }, titre), h('span', { class: 'meta' }, meta)));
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

  function aPropos() {
    return h('div', { class: 'page' }, h('span', { class: 'surtitre' }, 'À propos'), h('h1', null, 'L’histoire racontée par ses documents'),
      h('p', null, 'Source d’époque raconte l’histoire à partir de ce qu’ont écrit les gens de l’époque : chroniques, lettres, journaux, procès-verbaux, archives. Nous lisons ces documents nous-mêmes, dans leurs numérisations publiques (Gallica, Internet Archive, Wikisource, Papers Past, Europeana…).'),
      h('p', null, 'Chaque histoire est écrite pour tout le monde, sans rien supposer connu : on pose d’abord le décor, on présente les personnages, puis on raconte. Les faits précis viennent des documents d’époque ; le contexte général vient d’ouvrages de référence, et nous le signalons.'),
      h('p', null, 'Quand les textes se contredisent ou se taisent, nous le disons. À la fin de chaque histoire, la section « Comment on le sait » présente les documents lus et leurs limites.'),
      h('p', null, 'Suivez-nous sur X : ', h('a', { href: 'https://x.com/SourceDEpoque', target: '_blank', rel: 'noopener noreferrer' }, '@SourceDEpoque'), '.'));
  }

  function suggestions(a) {
    const l = D.index.filter((e) => e.id !== a.id);
    const non = l.filter((e) => !M.estLu(e.id));
    const base = non.length >= 3 ? non : l;
    const meme = melange(base.filter((e) => e.epoque === a.epoque)).slice(0, 2);
    const autres = melange(base.filter((e) => !meme.includes(e))).slice(0, 3 - meme.length);
    return [...meme, ...autres];
  }

  function article(id) {
    const e = D.index.find((x) => x.id === id);
    const a = D.articles[id];
    if (!a) {
      lireJson('data/histoire/' + encodeURIComponent(id) + '.json').then((x) => { D.articles[id] = x; if (location.hash === '#/a/' + id) rendre(); }, () => { main.replaceChildren(h('p', { class: 'chargement' }, 'Histoire introuvable.')); });
      return h('p', { class: 'chargement' }, 'Chargement de l’histoire…');
    }
    document.title = a.titre + ' — Source d’époque';
    const ep = (e && e.epoque) || '';
    const secs = a.sections || [];
    const finale = secs.findIndex((s) => /comment on le sait/i.test(s.titre));
    const recit = finale >= 0 ? secs.slice(0, finale) : secs;
    const sources = finale >= 0 ? secs.slice(finale) : [];
    const ancre = (i) => 'p' + (i + 1);
    const parAnnee = D.index.filter((x) => typeof x.annee === 'number').slice().sort((x, y) => x.annee - y.annee);
    const pos = parAnnee.findIndex((x) => x.id === id);
    const avant = pos > 0 ? parAnnee[pos - 1] : null;
    const apres = pos >= 0 && pos < parAnnee.length - 1 ? parAnnee[pos + 1] : null;
    const img = a.image && imageSure(a.image.url) ? a.image : null;
    const minutes = e ? e.minutes : '';
    const pourX = (titre, t) => (t ? h('details', null, h('summary', null, `${titre} · ${t.length.toLocaleString('fr-CA')} caractères`), h('pre', null, t),
      h('button', { class: 'bouton', type: 'button', onclick: async () => { if (await copier(t)) avis('Copié.'); } }, 'Copier')) : null);

    return [
      enteteLecture({
        visuel: img ? h('div', { class: 'une-img', style: fond(img.url), role: 'img', 'aria-label': img.alt || '' }) : null,
        surtitre: h('a', { class: 'surtitre', href: ep ? '#/epoques/' + ep : '#/epoques', style: { textDecoration: 'none' } }, [nomEpoque(ep), annee(a.annee)].filter(Boolean).join(' · ')),
        titre: a.titre, meta: `${minutes} min de lecture · ${(a.documents || []).length} documents d’époque`
      }),
      img ? h('p', { class: 'credit' }, [img.alt, img.credit, img.licence].filter(Boolean).join(' — ')) : null,
      h('div', { class: 'art-corps' },
        h('article', { class: 'texte' },
          h('p', { class: 'chapeau' }, a.chapeau),
          recit.map((s, i) => h('section', { id: ancre(i) }, h('h2', null, s.titre), (s.paragraphes || []).map((p) => h('p', null, p)))),
          h('div', { class: 'ornement', 'aria-hidden': 'true' }, '❦ ❦ ❦'),
          sources.length || (a.documents || []).length
            ? h('aside', { class: 'sources', id: 'sources' },
                sources.map((s) => [h('h2', null, s.titre), (s.paragraphes || []).map((p) => h('p', null, p))]),
                !sources.length ? h('h2', null, 'Comment on le sait') : null,
                (a.documents || []).length ? [h('p', null, h('strong', null, 'Les documents d’époque lus')),
                  h('ul', null, a.documents.map((d) => h('li', null, urlSure(d.url) ? h('a', { href: d.url, target: '_blank', rel: 'noopener noreferrer' }, d.titre) : d.titre,
                    ' — ', [d.auteur, d.date, d.bibliotheque, d.cote].filter(Boolean).join(' · '))))] : null,
                (a.inconnus || []).length ? h('details', null, h('summary', null, 'Ce que les documents ne disent pas'), h('ul', null, a.inconnus.map((x) => h('li', null, x)))) : null)
            : null),
        h('nav', { class: 'sommaire', 'aria-label': 'Sommaire' }, h('strong', null, 'Dans cette histoire'),
          recit.map((s, i) => h('a', { href: '#' + ancre(i), 'data-ancre': ancre(i), onclick: (ev) => { ev.preventDefault(); document.getElementById(ancre(i)).scrollIntoView({ behavior: 'smooth' }); } }, s.titre)),
          h('a', { href: '#sources', onclick: (ev) => { ev.preventDefault(); const s = document.getElementById('sources'); if (s) s.scrollIntoView({ behavior: 'smooth' }); } }, 'Comment on le sait'),
          h('p', { class: 'temps', id: 'temps-restant' }, `${minutes} min de lecture`))),
      h('div', { class: 'fin' },
        h('img', { class: 'sceau-fin', src: 'assets/plume.svg', alt: '' }),
        h('h2', null, 'Et ensuite ?'),
        h('p', { class: 'meta' }, 'D’autres histoires pour continuer le voyage.')),
      h('div', { class: 'bloc section', style: { marginTop: '24px' } },
        h('div', { class: 'grille' }, suggestions(a).map((x) => carte(x))),
        avant || apres ? h('div', { class: 'suite-temps', style: { marginTop: '28px' } },
          avant ? h('a', { href: '#/a/' + avant.id }, h('small', null, '← Avant, en ' + annee(avant.annee)), h('strong', null, avant.titre)) : h('span'),
          apres ? h('a', { href: '#/a/' + apres.id }, h('small', null, 'Après, en ' + annee(apres.annee) + ' →'), h('strong', null, apres.titre)) : h('span')) : null),
      a.tweetLong || a.tweet
        ? h('div', { class: 'pour-x' }, h('p', { class: 'surtitre' }, 'Partager sur X'),
            pourX('Récit complet en français', a.tweetLong), pourX('Full story in English', a.tweetLongEn), pourX('Tweet court', a.tweet), pourX('Short tweet (English)', a.tweetEn))
        : null
    ];
  }

  /* ---------- suivi de lecture ---------- */
  let suivi = null;
  function suivreLecture(id, total, fin) {
    const barre = document.getElementById('progression');
    const art = main.querySelector('.texte');
    const liens = [...main.querySelectorAll('.sommaire a[data-ancre]')];
    const temps = document.getElementById('temps-restant');
    const maj = () => {
      if (!art) return;
      const r = art.getBoundingClientRect();
      const p = Math.min(100, Math.max(0, ((innerHeight - r.top) / r.height) * 100));
      barre.style.width = p + '%';
      if (id && p > 3) M.progres(id, p);
      if (temps) temps.textContent = p >= 98 ? fin : `Encore ${Math.max(1, Math.round(total * (1 - p / 100)))} min`;
      let actif = null;
      for (const l of liens) { const s = document.getElementById(l.dataset.ancre); if (s && s.getBoundingClientRect().top < 140) actif = l; }
      liens.forEach((l) => l.classList.toggle('actif', l === actif));
    };
    let attente = false;
    suivi = () => { if (!attente) { attente = true; requestAnimationFrame(() => { attente = false; maj(); }); } };
    addEventListener('scroll', suivi, { passive: true });
    maj();
  }

  /* ---------- actualités ---------- */
  const URL_RELEVE = 'https://raw.githubusercontent.com/SamuelLachance/veille-monde/flux/actualites.json';
  const LOT_ACTUALITES = 12;
  const actu = { donnees: null, charge: 0, chargement: null, echec: false, mode: 'fiches', pays: '', limite: LOT_ACTUALITES, articles: new Map() };
  const formatDate = new Intl.DateTimeFormat('fr-CA', { dateStyle: 'long', timeZone: 'UTC' });
  const nomPays = (id) => actu.donnees?.pays[id] || id;
  const cheminActualites = (nom) => (location.protocol === 'file:' ? 'https://samuellachance.github.io/veille-monde/' : '') + 'data/' + nom;
  function dateActualite(iso, precision) {
    if (precision === 'annee') return iso.slice(0, 4);
    if (precision === 'mois') return new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
    return formatDate.format(new Date(iso));
  }

  function chargerActualites() {
    if (actu.chargement) return;
    actu.echec = false;
    const options = { signal: AbortSignal.timeout(12000) };
    actu.chargement = Promise.allSettled([lireJson(cheminActualites('actualites.json'), options), lireJson(URL_RELEVE, options)]).then(([site, direct]) => {
      const base = Array.isArray(site.value?.fiches) && site.value.pays ? site.value : actu.donnees;
      const releve = [base, actu.donnees, direct.value].filter((d) => d?.releve && Array.isArray(d.publications))
        .sort((a, b) => b.releve.localeCompare(a.releve))[0];
      if (base || releve) {
        if (!base) actu.mode = 'publications';
        actu.donnees = {
          pays: base?.pays || {}, fiches: base?.fiches || [],
          releve: releve?.releve || null, publications: releve?.publications || []
        };
      }
      actu.echec = !actu.donnees;
      actu.charge = Date.now();
    }).finally(() => {
      actu.chargement = null;
      if (location.hash.split('/')[1] === 'actualites') {
        const focus = document.activeElement.id;
        rendre();
        if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
      }
    });
  }

  const clePublication = (item) => encodeURIComponent(item.id || item.lien);
  const lienActualite = (item, fiche) => fiche ? '#/actualites/a/' + item.id : '#/actualites/publication/' + clePublication(item);
  const rubriqueActualite = (item) => [nomPays(item.pays), item.sujet].filter(Boolean).join(' · ');
  const dateAvecBalise = (item) => h('time', { datetime: item.date }, dateActualite(item.date, item.precision));

  function visuelActualite(photo, couverture, credit) {
    const cadre = couverture
      ? h('div', { class: 'une-img actualites-image' })
      : h('div', { class: 'carte-img sans', 'aria-hidden': 'true' }, '❦');
    if (photo && imageSure(photo.url)) {
      cadre.append(h('img', {
        class: 'actualites-photo', alt: credit ? photo.alt || '' : '', loading: couverture ? 'eager' : 'lazy',
        onload: (ev) => {
          ev.currentTarget.classList.add('chargee');
          if (credit) credit.hidden = false;
        },
        onerror: (ev) => ev.currentTarget.remove(),
        src: photo.url
      }));
    }
    return cadre;
  }

  function carteActualite(item, fiche, grande) {
    return carteEditoriale({
      href: lienActualite(item, fiche), grande,
      visuel: visuelActualite(item.image, false),
      surtitre: fiche ? rubriqueActualite(item) : nomPays(item.pays),
      titre: item.titre, resume: item.resume, meta: [item.source, item.source ? ' · ' : null, dateAvecBalise(item)]
    });
  }

  function uneActualites(item, fiche) {
    return couverture({
      actualite: true,
      visuel: visuelActualite(item?.image, true),
      surtitre: item ? ['Actualités', nomPays(item.pays)].filter(Boolean).join(' · ') : null,
      titre: item?.titre || 'Actualités',
      resume: item?.resume,
      actions: item ? [
        h('a', { class: 'bouton', href: lienActualite(item, fiche) }, fiche ? 'Lire l’actualité →' : 'Lire la publication →'),
        h('a', { class: 'bouton clair', href: '#dernieres-actualites', onclick: allerAuContenu('dernieres-actualites') }, 'Les dernières actualités'),
        h('span', { class: 'meta' }, dateAvecBalise(item))
      ] : null
    });
  }

  function allerAuContenu(id) {
    return (ev) => {
      ev.preventDefault();
      const el = document.getElementById(id);
      el.focus({ preventScroll: true });
      el.scrollIntoView();
    };
  }

  function messageActualite(message, action) {
    return h('div', { class: 'page' }, h('h1', null, 'Actualités'), h('p', { role: 'status' }, message), action);
  }

  function actualites() {
    if (!actu.echec && Date.now() - actu.charge > 120000) chargerActualites();
    if (!actu.donnees) {
      return actu.echec
        ? messageActualite('Les actualités sont indisponibles pour le moment.', h('button', { class: 'bouton contour', type: 'button', onclick: chargerActualites }, 'Réessayer'))
        : messageActualite('Chargement des actualités…');
    }

    const { fiches, publications, releve } = actu.donnees;
    const une = h('div');
    const grille = h('div', { class: 'grille' });
    const statut = h('p', { class: 'meta', role: 'status' });
    const suite = h('button', { class: 'bouton contour', type: 'button' }, 'Voir la suite');
    const pays = h('select', { id: 'actualites-pays' });
    const mode = h('select', { id: 'actualites-mode' },
      h('option', { value: 'fiches' }, 'Articles'),
      h('option', { value: 'publications' }, 'Publications d’origine'));
    mode.value = actu.mode;
    let vedette;

    function afficher() {
      const fiche = actu.mode === 'fiches';
      const liste = fiche ? fiches : publications;
      const ids = [...new Set(liste.map((item) => item.pays))].sort((a, b) => nomPays(a).localeCompare(nomPays(b), 'fr'));
      if (!ids.includes(actu.pays)) actu.pays = '';
      pays.replaceChildren(h('option', { value: '' }, 'Tous les pays'), ...ids.map((id) => h('option', { value: id }, nomPays(id))));
      pays.value = actu.pays;
      const selection = liste.filter((item) => !actu.pays || item.pays === actu.pays);
      if (vedette !== selection[0] || !une.firstChild) {
        vedette = selection[0];
        une.replaceChildren(uneActualites(vedette, fiche));
      }
      const autres = selection.slice(1);
      statut.textContent = !selection.length
        ? (fiche ? 'Aucun article disponible.' : 'Aucune publication disponible.')
        : !fiche && releve ? `Dernier relevé le ${formatDate.format(new Date(releve))}.` : '';
      grille.replaceChildren(...autres.slice(0, actu.limite).map((item, i) => carteActualite(item, fiche, i === 0)));
      suite.hidden = autres.length <= actu.limite;
    }
    mode.onchange = () => { actu.mode = mode.value; actu.limite = LOT_ACTUALITES; afficher(); };
    pays.onchange = () => { actu.pays = pays.value; actu.limite = LOT_ACTUALITES; afficher(); };
    suite.onclick = () => {
      const precedent = actu.limite;
      actu.limite += LOT_ACTUALITES;
      afficher();
      grille.children[precedent]?.focus();
    };
    afficher();
    return [une, h('section', { class: 'bloc section actualites', id: 'dernieres-actualites', tabindex: '-1' },
      teteSection('Les dernières actualités'),
      h('div', { class: 'actualites-commandes' },
        h('div', { class: 'actualites-filtre' }, h('label', { for: 'actualites-mode' }, 'Contenu'), mode),
        h('div', { class: 'actualites-filtre' }, h('label', { for: 'actualites-pays' }, 'Pays'), pays)),
      statut, grille, h('div', { class: 'actualites-suite' }, suite))];
  }

  const retourActualites = () => h('a', { class: 'bouton contour', href: '#/actualites' }, '← Toutes les actualités');

  function ouvrirArticleActualite(id) {
    if (!/^[a-z0-9-]+$/.test(id)) return messageActualite('Cette actualité est introuvable.', retourActualites());
    if (!actu.articles.has(id)) {
      actu.articles.set(id, null);
      lireJson(cheminActualites('actualites/' + id + '.json'), { signal: AbortSignal.timeout(12000) })
        .then((article) => { actu.articles.set(id, article); }, () => { actu.articles.set(id, false); })
        .then(() => { if (location.hash === '#/actualites/a/' + id) rendre(); });
    }
    const article = actu.articles.get(id);
    if (article === false) return messageActualite('Cette actualité est indisponible.', [
      h('button', { class: 'bouton', type: 'button', onclick: () => { actu.articles.delete(id); rendre(); } }, 'Réessayer'),
      ' ', retourActualites()
    ]);
    if (!article) return messageActualite('Chargement de l’actualité…');
    const entree = actu.donnees?.fiches.find((item) => item.id === id);
    return lireActualite({ ...article, sujet: entree?.sujet }, true);
  }

  function ouvrirPublication(cle) {
    if (!actu.donnees) return actualites();
    const item = actu.donnees.publications.find((p) => clePublication(p) === cle);
    return item ? lireActualite(item, false) : messageActualite('Cette publication ne figure plus parmi les dernières actualités.', retourActualites());
  }

  function lireActualite(item, fiche) {
    document.title = item.titre + ' — Source d’époque';
    const paragraphes = (item.details || '').split(/\n\s*\n/).filter(Boolean);
    const credit = item.image ? h('p', { class: 'credit', hidden: true }, item.image.alt, ' — ',
      h('a', { href: item.image.page, target: '_blank', rel: 'noopener noreferrer' }, item.image.credit || 'Wikimedia Commons'),
      ' · ', item.image.licence) : null;
    const documents = fiche ? item.documents : [{ url: item.lien, titre: item.titre, media: item.source }];
    const liste = fiche ? actu.donnees?.fiches : actu.donnees?.publications;
    const suite = (liste || []).filter((a) => fiche ? a.id !== item.id : a.lien !== item.lien);
    const proches = [...suite.filter((a) => a.pays === item.pays), ...suite.filter((a) => a.pays !== item.pays)].slice(0, 3);
    return [
      enteteLecture({
        actualite: true,
        visuel: visuelActualite(item.image, true, credit),
        surtitre: h('a', { class: 'surtitre', href: '#/actualites' }, [fiche ? 'Actualités' : 'Publication d’origine', rubriqueActualite(item)].filter(Boolean).join(' · ')),
        titre: item.titre, meta: [item.source, item.source ? ' · ' : null, dateAvecBalise(item)]
      }),
      credit,
      h('div', { class: 'art-corps' },
        h('article', { class: 'texte' },
          item.resume ? h('p', { class: 'chapeau', dir: 'auto' }, item.resume) : null,
          paragraphes.length ? h('section', { id: 'le-recit', tabindex: '-1' },
            h('h2', null, 'Les faits'), paragraphes.map((p) => h('p', null, p))) : null,
          item.resume || paragraphes.length ? h('div', { class: 'ornement', 'aria-hidden': 'true' }, '❦ ❦ ❦') : null,
          h('aside', { class: 'sources', id: 'sources', tabindex: '-1' },
            h('h2', null, fiche ? 'Comment on le sait' : 'Le document d’origine'),
            h('ul', null, documents.map((d) => h('li', null,
              urlSure(d.url) ? h('a', { href: d.url, target: '_blank', rel: 'noopener noreferrer' }, d.titre || d.media || d.url) : d.titre,
              d.media && d.titre ? ' — ' + d.media : null))))),
        h('nav', { class: 'sommaire', 'aria-label': 'Sommaire' }, h('strong', null, 'Dans cette actualité'),
          paragraphes.length ? h('a', { href: '#le-recit', 'data-ancre': 'le-recit', onclick: allerAuContenu('le-recit') }, 'Les faits') : null,
          h('a', { href: '#sources', 'data-ancre': 'sources', onclick: allerAuContenu('sources') }, fiche ? 'Comment on le sait' : 'Le document d’origine'))),
      h('div', { class: 'fin' },
        h('img', { class: 'sceau-fin', src: 'assets/plume.svg', alt: '' }),
        retourActualites()),
      proches.length ? h('section', { class: 'bloc section actualites' }, teteSection('À lire aussi'),
        h('div', { class: 'grille' }, proches.map((a) => carteActualite(a, fiche, false)))) : null
    ];
  }

  /* ---------- routage ---------- */
  function rendre() {
    if (suivi) { removeEventListener('scroll', suivi); suivi = null; }
    document.getElementById('progression').style.width = '0';
    const r = (location.hash || '#/').slice(1).split('/').filter(Boolean);
    const nouvelles = r[0] === 'actualites';
    const etiquette = nouvelles ? 'Chercher une actualité' : 'Chercher une histoire';
    champ.placeholder = nouvelles ? 'Un pays, un sujet…' : 'Une personne, un lieu, un siècle…';
    champ.setAttribute('aria-label', etiquette);
    document.getElementById('chercher-ouvrir').setAttribute('aria-label', etiquette);
    let vue;
    let nav = 'accueil';
    document.title = 'Source d’époque — l’histoire racontée par ses documents';
    if (nouvelles) {
      nav = 'actualites';
      document.title = 'Actualités — Source d’époque';
      if (r[2] && r[1] === 'a') {
        if (!actu.donnees && !actu.echec) chargerActualites();
        vue = ouvrirArticleActualite(r[2]);
      } else if (r[2] && r[1] === 'publication') vue = ouvrirPublication(r[2]);
      else vue = actualites();
    }
    else if (!D.index) vue = h('p', { class: 'chargement' }, 'Chargement des histoires…');
    else if (!D.index.length) vue = h('p', { class: 'chargement' }, D.indexErreur ? 'Impossible de charger les histoires. Réessayez dans un instant.' : 'Les premières histoires arrivent bientôt.');
    else if (r[0] === 'a' && r[1]) { vue = article(r[1]); nav = ''; }
    else if (r[0] === 'epoques') { vue = epoques(r[1]); nav = 'epoques'; }
    else if (r[0] === 'frise') { vue = frise(); nav = 'frise'; }
    else if (r[0] === 'a-propos') { vue = aPropos(); nav = 'a-propos'; }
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
    if (r[0] === 'actualites' && r[2] && main.querySelector('.texte')) suivreLecture(null, 0, '');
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
    if (location.hash.split('/')[1] === 'actualites') {
      const d = actu.donnees;
      const candidats = [
        ...(d?.fiches || []).map((item) => ({ item, fiche: true })),
        ...(d?.publications || []).map((item) => ({ item, fiche: false }))
      ];
      const resultats = candidats.filter(({ item }) => !q || simple([item.titre, item.resume, rubriqueActualite(item), item.source].filter(Boolean).join(' ')).includes(q)).slice(0, 12);
      res.replaceChildren(...(resultats.length ? resultats.map(({ item, fiche }) =>
        h('a', { href: lienActualite(item, fiche), onclick: fermer }, h('div', null, item.titre), h('small', null, rubriqueActualite(item), ' · ', dateAvecBalise(item))))
        : [h('p', { class: 'meta' }, 'Aucune actualité ne correspond.')]));
      return;
    }
    const l = (D.index || []).filter((e) => !q || simple(e.titre + ' ' + e.chapeau + ' ' + annee(e.annee) + ' ' + nomEpoque(e.epoque)).includes(q)).slice(0, 12);
    res.replaceChildren(...(l.length ? l.map((e) => h('a', { href: '#/a/' + e.id, onclick: fermer }, h('div', null, e.titre), h('small', null, [nomEpoque(e.epoque), annee(e.annee), e.minutes + ' min'].filter(Boolean).join(' · ')))) : [h('p', { class: 'meta' }, 'Aucune histoire ne correspond… pour l’instant.')]));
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
    if (location.hash.split('/')[1] !== 'actualites') rendre();
  });
})();
