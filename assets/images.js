/* Veille Monde — images d'un tweet : carte automatique quand il n'y a pas de photo. */
(function () {
  'use strict';
  const V = window.Veille;
  const h = V.h;
  function lignes(x, texte, large, max) {
    const l = [];
    let courante = '';
    for (const mot of texte.split(/\s+/)) {
      const essai = courante ? courante + ' ' + mot : mot;
      if (x.measureText(essai).width > large && courante) {
        l.push(courante);
        courante = mot;
      } else courante = essai;
    }
    if (courante) l.push(courante);
    if (l.length > max) {
      l.length = max;
      l[max - 1] = l[max - 1].replace(/\s+\S*$/, '') + '…';
    }
    return l;
  }

  /* Carte 1600 × 900 : sujet, phrase du tweet, source. */
  V.carteImage = function (texte, source, pays) {
    const c = document.createElement('canvas');
    c.width = 1600;
    c.height = 900;
    const x = c.getContext('2d');
    x.fillStyle = '#0b0b0b';
    x.fillRect(0, 0, 1600, 900);
    x.fillStyle = '#ffcf33';
    x.fillRect(0, 0, 24, 900);
    const premier = texte.split('\n')[0];
    const m = /^[^|]*?([A-ZÀ-Ü]{4,})\s*\|\s*(.+)$/u.exec(premier);
    const sujet = m ? m[1] : 'VEILLE';
    const phrase = m ? m[2] : premier;
    x.font = '700 40px Arial';
    x.fillText(`${sujet}${pays ? '  ·  ' + pays.toUpperCase() : ''}`, 90, 120);
    let taille = 84;
    let l;
    do {
      taille -= 4;
      x.font = `700 ${taille}px Georgia, serif`;
      l = lignes(x, phrase, 1400, 7);
    } while (taille > 46 && l.length * taille * 1.18 > 560);
    x.fillStyle = '#f4f1e6';
    l.forEach((t, i) => x.fillText(t, 90, 230 + i * taille * 1.18));
    x.fillStyle = '#ffcf33';
    x.font = '400 32px Arial';
    x.fillText(`Source : ${source || 'voir la réponse'}`.slice(0, 80), 90, 830);
    // L'œil du compte.
    x.lineWidth = 6;
    x.strokeStyle = '#ffcf33';
    x.beginPath();
    x.moveTo(1400, 820);
    x.quadraticCurveTo(1465, 750, 1530, 820);
    x.quadraticCurveTo(1465, 890, 1400, 820);
    x.stroke();
    x.beginPath();
    x.arc(1465, 820, 17, 0, 7);
    x.fill();
    return new Promise((ok) => c.toBlob(ok, 'image/png'));
  };

  /* Image automatique d'un sujet sans photo : la carte, affichée et jointe sans aucun geste. */
  V.blocCarte = function (texte, source, pays) {
    const boite = h('figure', { class: 'pub-image' });
    let attente = null;
    const refaire = () => {
      clearTimeout(attente);
      attente = setTimeout(async () => {
        const u = URL.createObjectURL(await V.carteImage(texte(), source, pays));
        V.vider(boite).appendChild(h('img', { src: u, alt: 'Carte du sujet', onload: () => URL.revokeObjectURL(u) }));
      }, 300);
    };
    refaire();
    boite.refaire = refaire;
    return boite;
  };
})();
