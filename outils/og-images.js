#!/usr/bin/env node
// Usage : node outils/og-images.js .   (depuis le dossier veille-canada ; à relancer après l’ajout d’histoires)
// Télécharge une vignette de 1200 px de chaque image d'histoire hébergée sur Wikimedia,
// pour que les aperçus des réseaux sociaux ne dépendent plus d'un lien externe refusé (403).
const fs = require('fs'), path = require('path');
const racine = process.argv[2];
const UA = 'VeilleMonde-collecteur/1.0 (+https://sourcedepoque.ca)';
const dossier = path.join(racine, 'data', 'histoire', 'images', 'apercu');
fs.mkdirSync(dossier, { recursive: true });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const index = JSON.parse(fs.readFileSync(path.join(racine, 'data', 'histoire', 'index.json'), 'utf8'));
  let ok = 0, ko = [];
  for (const e of index) {
    if (!/^https?:\/\/upload\.wikimedia\.org\//.test(e.image || '')) continue;
    const cible = path.join(dossier, e.id + '.jpg');
    if (fs.existsSync(cible)) { ok++; continue; }
    const art = JSON.parse(fs.readFileSync(path.join(racine, 'data', 'histoire', e.id + '.json'), 'utf8'));
    const nom = decodeURIComponent(((art.image && art.image.page) || e.image).split('/').pop().replace(/^File:/, ''));
    try {
      const api = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=1200&titles=' + encodeURIComponent('File:' + nom);
      const j = await (await fetch(api, { headers: { 'User-Agent': UA } })).json();
      const ii = Object.values(j.query.pages)[0].imageinfo;
      if (!ii) throw new Error('introuvable');
      const r = await fetch(ii[0].thumburl, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const type = r.headers.get('content-type') || '';
      const buf = Buffer.from(await r.arrayBuffer());
      fs.writeFileSync(type.includes('png') ? cible.replace(/\.jpg$/, '.png') : cible, buf);
      ok++;
    } catch (err) { ko.push(e.id + ' : ' + err.message); }
    await pause(300);
  }
  console.log('Vignettes : ' + ok + ' ; échecs : ' + ko.length);
  ko.forEach((x) => console.log('  ' + x));
})();
