'use strict';
/* Adresse de l'image d'aperçu qu'une page publie elle-même. Rien n'est copié. */
const MAUVAIS = /logo|default|placeholder|favicon|generic|social[-_]?share|fallback|avatar|icon|sprite|banner[-_]?site/i;
function imageDePage(html, adresse) {
  for (const m of String(html || '').slice(0, 400000).matchAll(/<meta[^>]*>/gi)) {
    if (!/(?:property|name)=["'](?:og:image(?::secure_url|:url)?|twitter:image(?::src)?)["']/i.test(m[0])) continue;
    const c = /content=["']([^"']+)["']/i.exec(m[0]);
    if (!c) continue;
    try {
      const u = new URL(c[1].replace(/&amp;/g, '&'), adresse);
      if (u.protocol === 'https:' && !MAUVAIS.test(u.pathname) && u.href.length < 600) return u.href;
    } catch {
      /* adresse invalide */
    }
  }
  return '';
}
module.exports = { imageDePage };
