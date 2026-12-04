/* Veille Monde — vidéos peu vues repérées sur les chaînes publiques. */
(function () {
  'use strict';
  const V = window.Veille;
  const h = V.h;
  const etat = V.etat;
  const D = { donnees: null, fr: {}, erreur: '', tri: 'radar', limite: 12, charge: 0, enCours: false };
  const ADRESSE = 'https://raw.githubusercontent.com/SamuelLachance/veille-monde/flux/videos.json';
  const NATURE = { officiel: 'Chaîne officielle', media: 'Média', 'media-etat': 'Média d’État', osint: 'Enquêteurs en sources ouvertes', partisan: 'Chaîne partisane' };
  const M = V.memoire.lire('videos', {});
  const DRAPEAU = { canada: '🇨🇦', france: '🇫🇷', 'etats-unis': '🇺🇸', ukraine: '🇺🇦', russie: '🇷🇺', 'royaume-uni': '🇬🇧', allemagne: '🇩🇪', italie: '🇮🇹', suede: '🇸🇪', norvege: '🇳🇴', danemark: '🇩🇰', finlande: '🇫🇮', pologne: '🇵🇱', algerie: '🇩🇿', maroc: '🇲🇦', tunisie: '🇹🇳', turquie: '🇹🇷', palestine: '🇵🇸', israel: '🇮🇱', liban: '🇱🇧', qatar: '🇶🇦', 'arabie-saoudite': '🇸🇦', emirats: '🇦🇪' };

  async function charger() {
    if (D.enCours || Date.now() - D.charge < 5 * 60000) return;
    D.enCours = true;
    try {
      const t = '?t=' + Math.floor(Date.now() / 60000);
      const r = await fetch(ADRESSE + t, { cache: 'no-store' });
      if (!r.ok) throw new Error('réponse ' + r.status);
      D.donnees = await r.json();
      // Vidéos trouvées dans les pages des institutions (aucun nombre de vues).
      const o = await fetch(ADRESSE.replace('videos.json', 'videos-officielles.json') + t, { cache: 'no-store' }).catch(() => null);
      if (o && o.ok) D.donnees.videos = D.donnees.videos.concat((await o.json()).videos.map((v) => ({ ...v, page: true, texte: v.titre, nature: 'officiel', vues: null, ecart: 0, duree: '' })));
      D.erreur = '';
      const f = await fetch('data/videos-fr.json' + t).catch(() => null);
      if (f && f.ok) D.fr = await f.json();
    } catch (e) {
      D.erreur = e.message;
    }
    D.charge = Date.now();
    D.enCours = false;
    if (etat.vue === 'videos') V.rendre();
  }

  function marquer(v, x) {
    M[v.id] = x;
    V.memoire.ecrire('videos', M);
    V.rendre();
  }

  function carte(v) {
    const fr = D.fr[v.id];
    const depart = fr ? fr.tweet : `${DRAPEAU[v.pays] || ''}👁️ VIDÉO | \n\nVidéo publiée par ${v.nom}.`;
    const zone = h('textarea', { class: 'pub-texte', rows: 5, 'aria-label': 'Texte du tweet', value: depart, 'data-cle': 'vid-' + v.id });
    const cadre = h('div', { class: 'pub-image' }, h('button', { class: 'bouton', type: 'button', onclick() {
      V.vider(cadre);
const adresse = v.page ? v.integre : v.lien + '?embed=1&mode=tme';
      if (v.page && v.type === 'fichier' && adresse) cadre.appendChild(h('video', { src: adresse, controls: true, preload: 'metadata', style: { width: '100%' } }));
      else if (adresse) cadre.appendChild(h('iframe', { src: adresse, title: 'Vidéo de ' + v.nom, width: '100%', height: v.page ? '300' : '520', style: { border: '0' }, loading: 'lazy', referrerpolicy: v.page ? 'strict-origin-when-cross-origin' : 'no-referrer', allow: 'fullscreen', sandbox: 'allow-scripts allow-same-origin allow-popups allow-presentation' }));
      else window.open(v.url, '_blank', 'noopener');
    } }, '▶ Voir la vidéo' + (v.duree ? ` (${v.duree})` : '')));
    return h('article', { class: 'pub-carte' },
      h('div', { class: 'pub-haut' }, h('span', { class: 'pub-type signal' }, NATURE[v.nature] || 'Chaîne'), h('span', { class: 'direct-meta' }, V.nomPays(v.pays))),
      h('h3', { class: 'direct-titre' }, fr ? fr.titre : v.nom),
      h('p', { class: 'direct-pourquoi' }, [V.ilYa(v.date), v.vues != null ? `${v.vues.toLocaleString('fr-CA')} vues` : 'vues inconnues', v.page ? 'page officielle' : '', v.ecart >= 1.5 ? `${v.ecart} fois plus vue que d’habitude` : ''].filter(Boolean).join(' · ')),
      fr ? null : h('p', { class: 'direct-note' }, '« ' + v.texte.slice(0, 260) + (v.texte.length > 260 ? '…' : '') + ' »'),
      cadre,
      h('p', { class: 'pub-alerte' }, (v.transmis ? 'Reprise d’une autre chaîne. ' : '') + 'À vérifier avant de publier : lieu, date et auteur de la vidéo.'),
      h('p', { class: 'direct-note' }, `Droits : présumez ${v.nom}. Aucune licence trouvée.`),
      zone,
      h('div', { class: 'pub-actions' },
        h('button', { class: 'bouton principal', type: 'button', onclick: () => window.open('https://x.com/intent/post?text=' + encodeURIComponent(zone.value), '_blank', 'noopener') }, 'Préparer le tweet'),
        h('a', { class: 'bouton', href: v.lien, target: '_blank', rel: 'noopener noreferrer' }, v.page ? 'Ouvrir la page' : 'Ouvrir l’original'),
        v.page ? h('a', { class: 'bouton', href: v.url, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir la vidéo') : null,
        fr ? null : h('a', { class: 'bouton', href: 'https://translate.google.com/?sl=auto&tl=fr&text=' + encodeURIComponent(v.texte.slice(0, 600)), target: '_blank', rel: 'noopener noreferrer' }, 'Traduire'),
        h('button', { class: 'bouton', type: 'button', onclick: () => marquer(v, 'publie') }, 'C’est publié'),
        h('button', { class: 'bouton discret', type: 'button', onclick: () => marquer(v, 'ecarte') }, 'Écarter')),
      V.blocReponse(v.lien, null));
  }

  etat.rendus.videos = function () {
    charger();
    const pays = etat.filtres.veille || '';
    const tri = { radar: (a, b) => b.points - a.points, recent: (a, b) => (a.date < b.date ? 1 : -1), hausse: (a, b) => b.ecart - a.ecart };
    const l = ((D.donnees && D.donnees.videos) || []).filter((v) => !M[v.id] && (!pays || v.pays === pays)).sort(tri[D.tri]);
    return [
      h('div', { class: 'pub-tete' },
        h('div', null, h('h2', null, 'Vidéos sous le radar'), h('p', null, D.donnees ? `${l.length} vidéos · relevé ${V.ilYa(D.donnees.genere)}` : D.erreur ? 'Relevé indisponible.' : 'Chargement…')),
        h('div', { class: 'pub-reglages' }, V.selectPays('vid-pays'), h('select', { class: 'bouton', value: D.tri, 'aria-label': 'Ordre', 'data-cle': 'vid-tri', onchange: (ev) => { D.tri = ev.target.value; V.rendre(); } }, h('option', { value: 'radar' }, 'Meilleures'), h('option', { value: 'recent' }, 'Plus récentes'), h('option', { value: 'hausse' }, 'En hausse')))),
      l.length ? h('div', { class: 'pub-grille' }, l.slice(0, D.limite).map(carte)) : V.vide('Rien ici pour l’instant.'),
      l.length > D.limite ? h('p', { style: { textAlign: 'center' } }, h('button', { class: 'bouton', type: 'button', onclick: () => { D.limite += 12; V.rendre(); } }, 'Afficher la suite')) : null
    ];
  };
})();
