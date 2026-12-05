/* Ajoute les nouveaux articles de data/histoire à index.json et marque les sujets faits.
 *   node outils/histoire-index.js "Début du sujet=id" ...  */
const fs = require('fs'), D = __dirname + '/../data/histoire/';
const idx = JSON.parse(fs.readFileSync(D + 'index.json')), deja = new Set(idx.map((e) => e.id));
for (const f of fs.readdirSync(D)) {
  if (f === 'index.json' || f === 'sujets.json') continue;
  const id = f.replace('.json', ''); if (deja.has(id)) continue;
  const x = JSON.parse(fs.readFileSync(D + f));
  for (const k of ['tweet', 'tweetEn']) if ((x[k] || '').length > 280) console.log('TROP LONG', id, k);
  for (const k of ['tweetLong', 'tweetLongEn']) if (!x[k] || x[k].length > 25000) console.log('TWEET LONG À REVOIR', id, k);
  idx.unshift({ id, titre: x.titre, date: x.date, chapeau: x.chapeau, image: x.image && x.image.url });
  console.log('+', id);
}
const im = idx.map((e) => e.image).filter(Boolean); if (new Set(im).size !== im.length) console.log('IMAGE EN DOUBLE');
fs.writeFileSync(D + 'index.json', JSON.stringify(idx, null, 1));
const S = JSON.parse(fs.readFileSync(D + 'sujets.json'));
const n = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").toLowerCase();
for (const a of process.argv.slice(2)) {
  const [debut, id] = a.split('='); if (!fs.existsSync(D + id + '.json')) { console.log('ABSENT', id); continue; }
  const s = S.sujets.filter((x) => n(x.sujet).startsWith(n(debut)));
  if (!s.length) console.log('SUJET INTROUVABLE', debut);
  for (const x of s) { x.etat = 'fait'; x.article = id; }
}
fs.writeFileSync(D + 'sujets.json', JSON.stringify(S, null, 1));
console.log('articles', idx.length, '· sujets faits', S.sujets.filter((x) => x.etat === 'fait').length, '/', S.sujets.length);
