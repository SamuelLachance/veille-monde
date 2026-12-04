/* Veille Monde — accueil « À publier » : choisir, retoucher et publier les tweets du jour. */
(function () {
  'use strict';
  const V = window.Veille;
  const h = V.h;
  const etat = V.etat;
  const M = V.memoire.lire('publication', { suivi: {}, objectif: 3, vuSignaux: null });
  M.suivi = M.suivi || {};
  const P = { onglet: 'choix', limite: 12, q: '' };
  const garder = () => V.memoire.ecrire('publication', M);
  const jour = (d) => V.jourLocal((d || new Date()).toISOString());

  // X compte tout lien pour 23 caractères.
  const compter = (t) => [...t.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length;

  function brouillonSignal(s) {
    const debut = `${s.service.replace(/\s*\(.*$/, '').slice(0, 70)} : « `;
    const place = 280 - compter(debut) - 2;
    const titre = [...s.titre];
    return `${debut}${titre.length > place ? titre.slice(0, place - 1).join('') + '…' : s.titre} »\n\n${s.lien}`;
  }

  function brouillonSignalEn(s) {
    const debut = `${s.service.replace(/\s*\(.*$/, '').slice(0, 70)}: "`;
    const place = 280 - compter(debut) - 2;
    const titre = [...s.titre];
    return `${debut}${titre.length > place ? titre.slice(0, place - 1).join('') + '…' : s.titre}"\n\n${s.lien}`;
  }

  /* Le lien vers la source est toujours dans le message, même après une retouche. */
  V.tweetAvecSource = function (texte, url) {
    const u = V.urlSure(url);
    return !u || texte.includes(u) ? texte : `${texte.trimEnd()}

${u}`;
  };
  const sourceDe = (c) => (c.type === 'signal' ? c.x.lien : (c.x.sources.find((s) => V.urlSure(s.url)) || {}).url);

  /* Viralité potentielle (1 à 5 étoiles) : ce que les autres médias ont raté monte, ce qu'ils ont déjà repris descend.
     La couverture = nombre de médias différents du relevé qui parlent du même fait (mêmes mots rares dans le titre). */
  const VIDES = new Set('avec dans pour selon apres avant contre entre leurs cette their about after under over from with that this what have been were will would could les des une sur par aux est sont mais plus tres'.split(' '));
  let indexCouverture = { source: null, mots: new Map() };
  const motsTitre = (t) => [...new Set(V.simplifier(t).split(' ').filter((m) => m.length >= 5 && !VIDES.has(m) && !/^\d+$/.test(m)))];
  function couverture(titre) {
    const d = etat.direct.donnees;
    if (!d) return 0;
    if (indexCouverture.source !== d) {
      const mots = new Map();
      const limite = Date.now() - 5 * 864e5;
      const medias = new Set(d.sources.filter((x) => x.media).map((x) => x.id));
      // Avant que le robot publie le champ media, on compte toutes les sources.
      const tous = !medias.size;
      d.signaux.forEach((s) => {
        if ((!tous && !medias.has(s.source)) || Date.parse(s.date) < limite) return;
        for (const m of motsTitre(s.titre)) {
          if (!mots.has(m)) mots.set(m, []);
          mots.get(m).push(s);
        }
      });
      indexCouverture = { source: d, mots };
    }
    const cherches = motsTitre(titre);
    if (cherches.length < 2) return 0;
    const seuil = Math.min(3, Math.ceil(cherches.length / 2));
    const compte = new Map();
    for (const m of cherches) {
      const l = indexCouverture.mots.get(m) || [];
      if (l.length > 400) continue; // mot trop courant pour distinguer un fait
      for (const s of l) compte.set(s, (compte.get(s) || 0) + 1);
    }
    const medias = new Set();
    for (const [s, n] of compte) if (n >= seuil) medias.add(s.service);
    return medias.size;
  }
  V.viralite = function (c) {
    const titres = c.type === 'fiche' ? [c.titre, ...(c.x.sources || []).map((x) => x.titre || '')] : [c.titre];
    const autres = Math.max(0, Math.max(...titres.map(couverture)) - (c.type === 'signal' ? 1 : 0));
    // La couverture pèse le plus : 0 média = 5 étoiles, 1 = 4 à 5, 2-3 = 4, 4-7 = 3, 8-15 = 2, plus = 1.
    let v = 2.5 + (autres === 0 ? 2.5 : autres === 1 ? 2 : autres <= 3 ? 1 : autres <= 7 ? 0 : autres <= 15 ? -1 : -2);
    const d = etat.direct.donnees;
    const src = c.type === 'signal' && d ? d.sources.find((x) => x.id === c.x.source) : null;
    const origine = c.type === 'signal' ? !(src && src.media) : (c.x.sources || []).some((x) => x.nature === 'origine');
    if (origine) v += 0.25;
    const heures = (Date.now() - Date.parse(c.date)) / 36e5;
    v += heures < 24 ? 0.25 : heures > 30 * 24 ? -2 : heures > 7 * 24 ? -1 : 0;
    if (c.type === 'fiche' ? c.x.image || c.x.apercu : c.x.image) v += 0.25;
    return { etoiles: Math.max(1, Math.min(5, Math.round(v))), autres };
  };
  V.etoilesViralite = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

  function candidats() {
    const l = [];
    const sujets = new Set();
    const connus = new Set(etat.d.evenements.flatMap((e) => e.sources.map((x) => x.url)));
    for (const s of (etat.direct.donnees && etat.direct.donnees.signaux) || []) {
      if (s.registre || connus.has(s.lien) || s.dateConnue === false) continue;
      const cle = V.simplifier(s.titre).slice(0, 80);
      if (sujets.has(cle)) continue;
      sujets.add(cle);
      const heures = Math.max(0, (Date.now() - Date.parse(s.date)) / 36e5);
      if (heures > 21 * 24) continue;
      const frais = heures < 24 ? 45 : heures < 72 ? 30 : heures < 168 ? 15 : 3;
      l.push({ cle: 's:' + s.id, type: 'signal', x: s, pays: s.pays, theme: s.themes[0] || '', date: s.date, titre: s.titre, texte: brouillonSignal(s), points: frais * 0.6 + Math.min(40, s.note * 3) + (s.texteLu ? 5 : 0), pourquoi: [heures < 24 ? 'moins de 24 h' : `paru ${V.ilYa(s.date)}`, s.niveau === 'prioritaire' ? 'sujet prioritaire' : 'à examiner', s.texteLu ? 'texte complet lu par le programme' : 'texte complet non lu'] });
    }
    for (const e of etat.d.evenements) {
      if (!e.tweet) continue;
      const j = Math.max(0, (Date.now() - Date.parse(e.date)) / 864e5);
      const frais = j < 3 ? 40 : j < 14 ? 28 : j < 45 ? 18 : j < 120 ? 9 : 2;
      const solide = { elevee: 14, moyenne: 8, faible: 0 }[e.fiabilite] || 4;
      l.push({ cle: 'e:' + e.id, type: 'fiche', x: e, pays: e.veille, theme: e.categorie, date: e.date, titre: e.titre, texte: e.tweet, points: frais + solide + e.suspicion * 4 + (e.anomalies.length > 2 ? 4 : 0) - (e.statut === 'non-verifie' ? 12 : 0), pourquoi: [V.dateCourte(e.date), `sources : ${V.nom('fiabilites', e.fiabilite).toLowerCase()}`, `suspicion ${e.suspicion}/5`] });
    }
    const en = M.langue === 'en';
    for (const c of l) {
      if (en) {
        c.texte = c.type === 'fiche' ? c.x.tweetEn || '' : brouillonSignalEn(c.x);
        c.sansEn = c.type === 'fiche' && !c.x.tweetEn;
      }
      c.cleTexte = en ? c.cle + ':en' : c.cle;
      const m = M.suivi[c.cle];
      const mt = M.suivi[c.cleTexte];
      const base0 = c.texte;
      if (mt && mt.texte && mt.base === c.texte) c.texte = mt.texte;
      c.base = base0;
      // Le lien va dans la réponse : on l'enlève des textes retouchés avant ce changement.
      const lienSource = sourceDe(c);
      if (lienSource) c.texte = c.texte.split(lienSource).join('').trimEnd();
      c.etat = (m && m.etat) || '';
      c.quand = m && m.quand;
    }
    for (const c of l) {
      c.viral = V.viralite(c);
      // Classement : la viralité d'abord; l'ancienne note ne départage que les égalités.
      c.points = c.viral.etoiles * 100 + c.points;
      c.pourquoi.unshift(c.viral.autres ? `repris par ${c.viral.autres} autre${c.viral.autres > 1 ? 's' : ''} média${c.viral.autres > 1 ? 's' : ''}` : 'aucun autre média ne l’a repris');
    }
    return l.sort((a, b) => b.points - a.points);
  }

  /* Sélection du jour : les meilleurs, sans répéter le même pays et thème. */
  function selection(libres, n) {
    const pris = [];
    const vus = new Map();
    const paires = new Set();
    for (const c of libres) {
      const k = c.pays + c.theme;
      if (paires.has(k) || (vus.get(c.pays) || 0) >= Math.ceil(n / 2)) continue;
      paires.add(k);
      vus.set(c.pays, (vus.get(c.pays) || 0) + 1);
      pris.push(c);
      if (pris.length === n) return pris;
    }
    for (const c of libres) if (pris.length < n && !pris.includes(c)) pris.push(c);
    return pris;
  }

  function marquer(c, valeur) {
    const avant = M.suivi[c.cle];
    M.suivi[c.cle] = { ...(avant || {}), etat: valeur, quand: new Date().toISOString(), titre: c.titre };
    garder();
    V.rendre();
    V.avis({ publie: 'Marqué comme publié.', garde: 'Gardé pour plus tard.', ecarte: 'Écarté.', '': 'Remis dans la liste.' }[valeur]);
  }

  /* Réponse à mettre sous le tweet : la source, et le crédit de la photo. */
  V.texteReponse = function (url, image) {
    const u = V.urlSure(url);
    return [u ? `Source : ${u}` : '', image ? `Photo : ${image.credit || 'Wikimedia Commons'} (${image.licence}) ${image.page}` : ''].filter(Boolean).join('\n\n');
  };
  V.blocReponse = function (url, image) {
    const texte = V.texteReponse(url, image);
    if (!texte) return null;
    const adresse = h('input', { type: 'url', class: 'pub-adresse', placeholder: 'Collez ici le lien de votre tweet', 'aria-label': 'Lien de votre tweet publié' });
    return h('div', { class: 'pub-reponse' },
      h('strong', null, 'Réponse à mettre sous le tweet'),
      h('p', null, texte),
      h('div', { class: 'pub-actions' },
        h('button', { class: 'bouton', type: 'button', async onclick() { try { if (await V.copierTexte(texte)) V.avis('Réponse copiée.'); } catch { V.avis('Copie impossible : sélectionnez le texte.', true); } } }, 'Copier la réponse'),
        adresse,
        h('button', { class: 'bouton', type: 'button', onclick() {
          const m = /^https:[/][/](?:www[.])?(?:x|twitter)[.]com[/][^/]+[/]status[/]([0-9]+)/.exec(adresse.value.trim());
          if (!m) return V.avis('Collez le lien de votre tweet publié.', true);
          window.open('https://x.com/intent/post?in_reply_to=' + m[1] + '&text=' + encodeURIComponent(texte), '_blank', 'noopener');
        } }, 'Répondre dans X')));
  };

  /* X n'accepte aucune photo par lien : sur PC on la copie (Ctrl+V dans X), sur téléphone on la partage avec le texte. */
  V.imagePng = async function (url) {
    const r = await fetch(url, { referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error('image ' + r.status);
    const bitmap = await createImageBitmap(await r.blob());
    const c = document.createElement('canvas');
    c.width = bitmap.width;
    c.height = bitmap.height;
    c.getContext('2d').drawImage(bitmap, 0, 0);
    return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('conversion'))), 'image/png'));
  };
  /* Avec l'extension du dossier extension-x, l'image est jointe au brouillon dans X. Sinon : copie et Ctrl+V. */
  V.integrerDansX = async function (texte, blob) {
    if (document.documentElement.dataset.veilleExtension !== '1') return V.publierAvecPhoto(texte, null, blob);
    const donnees = await new Promise((ok, ko) => {
      const l = new FileReader();
      l.onload = () => ok(l.result);
      l.onerror = ko;
      l.readAsDataURL(blob);
    });
    const recu = await new Promise((ok) => {
      const fin = (r) => { window.removeEventListener('message', ecoute); ok(r); };
      const ecoute = (m) => { if (m.source === window && m.data && 'veilleRecu' in m.data) fin(m.data.veilleRecu); };
      window.addEventListener('message', ecoute);
      setTimeout(() => fin(false), 2500);
      window.postMessage({ veilleImage: donnees }, location.origin);
    });
    if (!recu) return V.publierAvecPhoto(texte, null, blob);
    window.open('https://x.com/intent/post?text=' + encodeURIComponent(texte), '_blank', 'noopener');
  };

  V.publierOuJoindre = async function (texte, photo) {
    if (photo && document.documentElement.dataset.veilleExtension === '1') {
      const blob = await V.imagePng(photo.url).catch(() => null);
      if (blob) return V.integrerDansX(texte, blob);
    }
    return V.publierAvecPhoto(texte, photo);
  };

  V.publierAvecPhoto = async function (texte, image, blob) {
    const lienX = 'https://x.com/intent/post?text=' + encodeURIComponent(texte);
    if (!image && !blob) return void window.open(lienX, '_blank', 'noopener');
    const png = () => (blob ? Promise.resolve(blob) : V.imagePng(image.url));
    const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    try {
      if (mobile && navigator.canShare) {
        const f = new File([await png()], 'veille.png', { type: 'image/png' });
        if (navigator.canShare({ files: [f] })) {
          await navigator.clipboard.writeText(texte).catch(() => {});
          await navigator.share({ files: [f], text: texte });
          return;
        }
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]);
      V.avis('Photo copiée : dans X, faites Ctrl+V.');
      window.open(lienX, '_blank', 'noopener');
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      V.avis('Photo non copiée : utilisez « Enregistrer l’image ».', true);
      window.open(lienX, '_blank', 'noopener');
    }
  };

  /* L'aperçu reste chez le média. L'utilisateur voit à qui il appartient, puis décide de l'intégrer ou non. */
  V.blocApercu = function (a, texte) {
    if (!a || !V.urlSure(a.url)) return null;
    const boite = h('div', { class: 'pub-image' });
    const connu = a.droits && a.droits !== 'non indiqué';
    const ligne = (nom, valeur) => [h('dt', null, nom), h('dd', null, valeur)];
    // L'image se montre tout de suite; les droits et la copie s'ouvrent au clic. Image morte : le bloc disparaît.
    const voir = () => h('img', { src: a.url, alt: 'Image de l’article de ' + a.media, loading: 'lazy', referrerpolicy: 'no-referrer', onerror: () => boite.remove() });
    boite.appendChild(voir());
    boite.appendChild(h('button', { class: 'bouton', type: 'button', onclick() {
      V.vider(boite);
      boite.appendChild(voir());
      boite.appendChild(h('dl', { class: 'pub-droits' },
        ligne('Droits', connu ? a.droits : 'Non indiqué : présumez le média, l’agence ou le photographe'),
        ligne('Trouvé dans', connu ? a.origineDroits : 'rien dans l’article'),
        ligne('Média', a.media),
        ligne('Licence', 'Aucune licence libre trouvée. Autorisation non obtenue.'),
        ligne('Risque', connu && /AFP|Reuters|Getty|Associated Press|\bAP\b|Presse Canadienne|Canadian Press|Bloomberg|EPA|dpa/i.test(a.droits) ? 'Élevé : agence qui réclame souvent' : 'Réel : à vous de juger si votre usage est équitable')));
      const accord = h('input', { type: 'checkbox' });
      let blob = null;
      const etat = h('p', { class: 'direct-note' });
      const integrer = h('button', { class: 'bouton principal', type: 'button', disabled: true, onclick() {
        V.integrerDansX(texte(), blob);
      } }, 'Intégrer cette image au tweet');
      /* L'image n'est préparée qu'après l'accord : le clic suivant copie et ouvre X sans attente. */
      accord.addEventListener('change', async () => {
        integrer.disabled = true;
        if (!accord.checked) return;
        etat.textContent = 'Préparation de l’image…';
        try {
          if (!blob) blob = await V.imagePng(a.url).catch(() => V.imagePng('https://images.weserv.nl/?w=1600&we&output=png&url=' + encodeURIComponent(a.url)));
          etat.textContent = 'Image prête.';
          integrer.disabled = !accord.checked;
        } catch {
          etat.textContent = 'Ce média refuse la copie automatique : clic droit sur l’image, « Copier l’image », puis Ctrl+V dans X.';
        }
      });
      boite.appendChild(h('label', { class: 'case' }, accord, 'J’ai lu à qui appartient l’image et je décide de l’utiliser.'));
      boite.appendChild(h('div', { class: 'pub-actions' }, integrer, h('a', { class: 'bouton', href: a.page, target: '_blank', rel: 'noopener noreferrer' }, 'Vérifier dans l’article')));
      boite.appendChild(etat);
      boite.appendChild(h('p', { class: 'direct-note' }, 'Crédit à mettre dans la réponse : Image : ' + (connu ? a.droits + ', via ' : '') + a.media));
    } }, 'Voir les droits et utiliser cette image'));
    return boite;
  };

  V.blocImage = function (e) {
    const i = e && e.image;
    if (!i) return null;
    const credit = 'Photo d’illustration : ' + (i.credit || 'Wikimedia Commons') + ' (' + i.licence + ')';
    return h('figure', { class: 'pub-image' },
      h('img', { src: i.url, alt: i.alt, loading: 'lazy', referrerpolicy: 'no-referrer' }),
      h('figcaption', null, h('a', { href: i.page, target: '_blank', rel: 'noopener noreferrer' }, credit)),
      h('button', { class: 'bouton', type: 'button', async onclick() {
        try {
          const r = await fetch(i.url, { referrerPolicy: 'no-referrer' });
          if (!r.ok) throw new Error(String(r.status));
          const a = h('a', { href: URL.createObjectURL(await r.blob()), download: e.id + (i.url.toLowerCase().endsWith('png') ? '.png' : '.jpg') });
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          await navigator.clipboard.writeText(credit).catch(() => {});
          V.avis('Image enregistrée; crédit copié.');
        } catch {
          window.open(i.url, '_blank', 'noopener');
        }
      } }, 'Enregistrer l’image'));
  };

  function carte(c, rang) {
    const zone = h('textarea', { class: 'pub-texte', rows: 6, 'aria-label': 'Texte du tweet', value: c.texte, 'data-cle': 'pub-' + c.cle });
    const compte = h('span', { class: 'pub-compte', 'aria-live': 'off' });
    const bPublier = h('button', { class: 'bouton principal', type: 'button' }, (c.type === 'fiche' && c.x.image ? 'Publier avec la photo' : 'Publier'));
    const photo = c.type === 'fiche' ? c.x.image : null;
    const maj = () => {
      bPublier.textContent = (c.type === 'fiche' && c.x.image ? 'Publier avec la photo' : 'Publier');
      const n = compter(zone.value);
      compte.textContent = `${n} / 280`;
      compte.classList.toggle('trop', n > 280);
      bPublier.disabled = n > 280 || !zone.value.trim();
    };
    zone.addEventListener('input', () => {
      c.texte = zone.value;
      M.suivi[c.cleTexte] = { ...(M.suivi[c.cleTexte] || {}), texte: zone.value, base: c.base };
      garder();
      maj();
    });
    bPublier.addEventListener('click', () => V.publierOuJoindre(zone.value, photo));
    maj();
    const lien = c.type === 'signal' ? V.urlSure(c.x.lien) : c.x.sources[0] && V.urlSure(c.x.sources[0].url);
    return h(
      'article',
      { class: 'pub-carte' },
      h('div', { class: 'pub-haut' }, rang ? h('span', { class: 'pub-rang' }, String(rang)) : null, h('span', { class: 'pub-type ' + c.type }, c.type === 'signal' ? 'Nouveau rapport' : 'Fiche vérifiée'), h('span', { class: 'direct-meta' }, V.nomPays(c.pays)), h('span', { class: 'pub-viral', title: 'Viralité potentielle : plus l’information est rare dans les médias, plus elle monte' }, 'Viralité ' + V.etoilesViralite(c.viral.etoiles))),
      h('h3', { class: 'direct-titre' }, c.titre),
      h('p', { class: 'direct-pourquoi' }, c.pourquoi.join(' · ')),
      c.sansEn ? h('p', { class: 'pub-alerte' }, 'Pas encore de version anglaise pour cette fiche. ', h('a', { href: 'https://translate.google.com/?sl=fr&tl=en&text=' + encodeURIComponent(c.x.tweet || ''), target: '_blank', rel: 'noopener noreferrer' }, 'Traduire le tweet français'), ' (à relire avant de publier).') : null,
      c.type === 'signal' ? h('p', { class: 'pub-alerte' }, 'Brouillon automatique : lisez la source avant de publier.') : null,
      c.type === 'fiche' ? V.blocImage(c.x) : null,
      photo ? h('p', { class: 'direct-note' }, 'Sur PC : la photo est copiée, faites Ctrl+V dans X. Sur téléphone : choisissez X dans le menu de partage.') : null,
      c.type === 'fiche' ? (photo ? null : V.blocApercu(c.x.apercu, () => zone.value)) : V.blocApercu(c.x.image ? { url: c.x.image, page: c.x.lien, media: c.x.service, droits: 'non indiqué' } : null, () => zone.value),
      zone,
      h('div', { class: 'pub-actions' }, compte, bPublier,
        h('button', { class: 'bouton', type: 'button', async onclick() { try { if (await V.copierTexte(zone.value)) V.avis('Tweet copié.'); } catch { zone.select(); V.avis('Appuyez sur Ctrl+C.', true); } } }, 'Copier'),
        c.etat === 'publie' ? null : h('button', { class: 'bouton', type: 'button', onclick: () => marquer(c, 'publie') }, 'C’est publié'),
        c.etat ? h('button', { class: 'bouton discret', type: 'button', onclick: () => marquer(c, '') }, 'Remettre') : [h('button', { class: 'bouton discret', type: 'button', onclick: () => marquer(c, 'garde') }, 'Plus tard'), h('button', { class: 'bouton discret', type: 'button', onclick: () => marquer(c, 'ecarte') }, 'Écarter')]),
      V.blocReponse(sourceDe(c), c.type === 'fiche' ? c.x.image : null),
      h('p', { class: 'pub-liens' }, lien ? h('a', { href: lien, target: '_blank', rel: 'noopener noreferrer' }, 'Lire la source') : null, c.type === 'fiche' ? [' · ', h('button', { class: 'bouton discret', type: 'button', onclick: () => V.ouvrirEvenement(c.x.id) }, 'Voir la fiche')] : null)
    );
  }

  function rendrePublier() {
    const d = etat.direct.donnees;
    if (!d && !etat.direct.erreur) V.chargerDirect();
    const pays = etat.filtres.veille || '';
    const tous = candidats().filter((c) => !pays || c.pays === pays);
    const libres = tous.filter((c) => !c.etat);
    const aujourdhui = jour();
    const faits = Object.values(M.suivi).filter((m) => m.etat === 'publie' && m.quand && V.jourLocal(m.quand) === aujourdhui).length;
    const mots = V.simplifier(P.q).split(/\s+/).filter(Boolean);
    const chercher = (l) => l.filter((c) => mots.every((m) => V.simplifier(c.titre + ' ' + c.texte).includes(m)));
    const choix = selection(libres.filter((c) => c.type === 'fiche'), M.objectif);
    const listes = { choix, rapports: chercher(libres.filter((c) => c.type === 'signal')), fiches: chercher(libres.filter((c) => c.type === 'fiche')), garde: tous.filter((c) => c.etat === 'garde'), publie: tous.filter((c) => c.etat === 'publie').sort((a, b) => (a.quand < b.quand ? 1 : -1)), ecarte: tous.filter((c) => c.etat === 'ecarte') };
    const noms = { choix: 'Choix du jour', rapports: 'Rapports à analyser', fiches: 'Fiches vérifiées', garde: 'Plus tard', publie: 'Publiés', ecarte: 'Écartés' };
    const liste = listes[P.onglet];
    const vieux = d && Date.now() - Date.parse(d.genere) > 36e5;
    const notif = 'Notification' in window && Notification.permission !== 'granted';
    return [
      h('div', { class: 'pub-tete' },
        h('div', null, h('h2', null, faits >= M.objectif ? 'Objectif du jour atteint' : 'Quoi publier aujourd’hui?'), h('p', null, `${faits} publié${faits > 1 ? 's' : ''} sur ${M.objectif}`, ' · ', h('span', { class: vieux || etat.direct.erreur ? 'pub-alerte' : '' }, d ? `dernier relevé ${V.ilYa(d.genere)}` : etat.direct.erreur ? 'relevé indisponible' : 'chargement des rapports…'), d ? ` · ${listes.rapports.length} nouveaux rapports` : '')),
        h('div', { class: 'pub-reglages' }, V.selectPays('pub-pays'), h('label', null, 'Langue ', h('select', { class: 'bouton', value: M.langue === 'en' ? 'en' : 'fr', 'aria-label': 'Langue des tweets', 'data-cle': 'pub-langue', onchange: (ev) => { M.langue = ev.target.value; garder(); V.rendre(); } }, h('option', { value: 'fr' }, 'Français'), h('option', { value: 'en' }, 'English'))), h('label', null, 'Par jour ', h('select', { class: 'bouton', value: String(M.objectif), 'data-cle': 'pub-objectif', onchange: (ev) => { M.objectif = Number(ev.target.value); garder(); V.rendre(); } }, [1, 2, 3, 5, 8].map((n) => h('option', { value: String(n) }, String(n))))), notif ? h('button', { class: 'bouton', type: 'button', onclick: () => Notification.requestPermission().then(() => V.rendre()) }, 'M’avertir des rapports prioritaires') : null)),
      h('div', { class: 'pub-onglets', role: 'group', 'aria-label': 'Listes' }, Object.keys(noms).map((k) => h('button', { class: 'bouton' + (P.onglet === k ? ' actif' : ''), type: 'button', 'aria-pressed': String(P.onglet === k), 'data-cle': 'pub-onglet-' + k, onclick: () => { P.onglet = k; P.limite = 12; V.rendre(); } }, k === 'choix' ? noms[k] : `${noms[k]} (${listes[k].length})`))),
      P.onglet === 'rapports' || P.onglet === 'fiches' ? h('input', { class: 'pub-recherche', type: 'search', placeholder: 'Chercher un sujet…', 'aria-label': 'Chercher un sujet', value: P.q, 'data-cle': 'pub-q', oninput: V.delai((ev) => { P.q = ev.target.value; V.rendre(); }, 250) }) : null,
      liste.length ? h('div', { class: 'pub-grille' }, liste.slice(0, P.limite).map((c, i) => carte(c, P.onglet === 'choix' ? i + 1 : 0))) : V.vide('Rien ici pour l’instant.'),
      liste.length > P.limite ? h('p', { style: { textAlign: 'center' } }, h('button', { class: 'bouton', type: 'button', 'data-cle': 'pub-plus', onclick: () => { P.limite += 12; V.rendre(); } }, 'Afficher la suite')) : null,
      h('p', { class: 'direct-note' }, 'Votre suivi reste dans ce navigateur. Le bouton prépare le tweet : rien ne part sans vous.')
    ];
  }

  V.brouillonSignal = brouillonSignal;
  V.surDirect = function (d) {
    if (!d) return;
    const prio = d.signaux.filter((s) => s.niveau === 'prioritaire' && Date.now() - Date.parse(s.date) < 48 * 36e5);
    const avant = M.vuSignaux;
    const neufs = avant ? prio.filter((s) => !avant.includes(s.id)) : [];
    M.vuSignaux = [...new Set([...(avant || []), ...prio.map((s) => s.id)])].slice(-500);
    garder();
    if (neufs.length && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification(neufs.length === 1 ? 'Rapport prioritaire' : `${neufs.length} rapports prioritaires`, { body: neufs[0].titre }); } catch { /* non pris en charge */ }
    }
    if (etat.vue !== 'publier') return;
    // On ne remplace jamais un texte en cours d'écriture.
    const a = document.activeElement;
    if (!(a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT'))) V.rendre();
  };
  etat.rendus.publier = rendrePublier;
})();
