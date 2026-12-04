'use strict';
/* Trouve les vidéos d'une page officielle. Rien n'est copié : on garde seulement leur adresse. */
const decoder = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#0?38;/g, '&').trim();
const LECTEURS = [
  [/^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/, (m) => ({ type: 'youtube', url: 'https://www.youtube.com/watch?v=' + m[1], integre: 'https://www.youtube-nocookie.com/embed/' + m[1] })],
  [/^https:\/\/player\.vimeo\.com\/video\/(\d+)/, (m) => ({ type: 'vimeo', url: 'https://vimeo.com/' + m[1], integre: 'https://player.vimeo.com/video/' + m[1] + '?dnt=1' })],
  [/^https:\/\/(?:www\.|geo\.)?dailymotion\.com\/(?:embed\/video\/|player[^?]*\?video=)(\w+)/, (m) => ({ type: 'dailymotion', url: 'https://www.dailymotion.com/video/' + m[1], integre: 'https://www.dailymotion.com/embed/video/' + m[1] })],
  [/^https:\/\/players\.brightcove\.net\/[\w/.-]+\?\S*videoId=\S+/, (m) => ({ type: 'brightcove', url: m[0], integre: m[0] })],
  [/^https:\/\/[\w.-]+\/videos\/embed\/[\w-]{8,}|^https:\/\/play\.mediaflow\.com\/ovp\/[\w/-]+|^https:\/\/[\w.-]+\/embed\/secure\/iframe\/entryId\/[\w/-]+/, (m) => ({ type: 'institution', url: m[0], integre: '' })]
];
// Simple lien vers une vidéo YouTube, sans lecteur dans la page.
const LIEN_YOUTUBE = /^https:\/\/(?:youtu\.be\/|(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:\S*&)?v=|live\/|shorts\/))([\w-]{11})/;

function videosDePage(html, adresse) {
  // Menus, pieds de page et colonnes : la même vidéo y revient sur toutes les pages.
  const s = String(html || '').replace(/<(nav|header|footer|aside|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const l = new Map();
  const absolu = (u) => {
    try {
      const x = new URL(decoder(u), adresse);
      return x.protocol === 'https:' && x.href.length < 600 ? x.href : '';
    } catch {
      return '';
    }
  };
  const lecteur = (u) => {
    for (const [re, f] of LECTEURS) {
      const m = re.exec(u);
      if (m) {
        const v = f(m);
        l.set(v.url, v);
        return true;
      }
    }
    return false;
  };
  for (const m of s.matchAll(/<iframe\b[^>]*?\s(?:data-)?(?:lazy-)?src=["']([^"']+)["']/gi)) lecteur(absolu(m[1]));
  for (const m of s.matchAll(/<(?:video|source)\b[^>]*?\ssrc=["']([^"']+\.(?:mp4|webm|m3u8)(?:\?[^"']*)?)["']/gi)) {
    const u = absolu(m[1]);
    if (u) l.set(u, { type: 'fichier', url: u, integre: /\.m3u8/i.test(u) ? '' : u });
  }
  for (const m of s.matchAll(/<meta\b[^>]*property=["']og:video(?::secure_url|:url)?["'][^>]*>/gi)) {
    const c = /content=["']([^"']+)["']/i.exec(m[0]);
    const u = c && absolu(c[1]);
    if (u && !lecteur(u) && /\.(mp4|webm)(\?|$)/i.test(u)) l.set(u, { type: 'fichier', url: u, integre: u });
  }
  for (const m of s.matchAll(/<a\b[^>]*\shref=["']([^"']+\.mp4(?:\?[^"']*)?)["']/gi)) {
    const u = absolu(m[1]);
    if (u) l.set(u, { type: 'fichier', url: u, integre: u });
  }
  for (const m of s.matchAll(/<a\b[^>]*\shref=["']([^"']+)["']/gi)) {
    const y = LIEN_YOUTUBE.exec(absolu(m[1]));
    if (y && l.size < 4) l.set('https://www.youtube.com/watch?v=' + y[1], { type: 'youtube', url: 'https://www.youtube.com/watch?v=' + y[1], integre: 'https://www.youtube-nocookie.com/embed/' + y[1] });
  }
  return [...l.values()].slice(0, 4);
}

module.exports = { videosDePage };
