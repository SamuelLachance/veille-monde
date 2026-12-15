/* Reconstruit data/histoire/index.json à partir des articles et marque les sujets faits.
 *   node outils/histoire-index.js ["video:identifiant=id" ...]
 * Les entrées « Début du sujet=id » restent acceptées.
 * Chaque entrée : id, titre, chapeau, image, date, annee, epoque, minutes. Les plus récents d'abord. */
const fs = require('fs'), D = __dirname + '/../data/histoire/';
const ancien = fs.existsSync(D + 'index.json') ? JSON.parse(fs.readFileSync(D + 'index.json')) : [];
const ordre = new Map(ancien.map((e, i) => [e.id, i]));
const EPOQUES = [[-99999, 476, 'antiquite'], [476, 1492, 'moyen-age'], [1492, 1789, 'temps-modernes'], [1789, 1914, 'xixe'], [1914, 99999, 'xxe']];
const idx = [];
for (const f of fs.readdirSync(D)) {
  if (f === 'index.json' || f === 'sujets.json' || !f.endsWith('.json')) continue;
  const id = f.slice(0, -5), x = JSON.parse(fs.readFileSync(D + f));
  for (const k of ['tweet', 'tweetEn']) if ((x[k] || '').length > 280) console.log('TROP LONG', id, k);
  for (const k of ['tweetLong', 'tweetLongEn']) if (!x[k] || x[k].length > 25000) console.log('TWEET LONG À REVOIR', id, k);
  if (typeof x.annee !== 'number') console.log('ANNÉE MANQUANTE', id);
  const mots = (x.sections || []).reduce((n, s) => n + (s.paragraphes || []).join(' ').split(/\s+/).length, 0);
  const ep = EPOQUES.find(([a, b]) => x.annee >= a && x.annee < b);
  idx.push({ id, titre: x.titre, chapeau: x.chapeau, image: x.image && x.image.url, date: x.date, annee: x.annee, epoque: ep ? ep[2] : null, minutes: Math.max(1, Math.round(mots / 230)) });
}
idx.sort((a, b) => (ordre.has(a.id) ? ordre.get(a.id) : -1) - (ordre.has(b.id) ? ordre.get(b.id) : -1));
const im = idx.map((e) => e.image).filter(Boolean); if (new Set(im).size !== im.length) console.log('IMAGE EN DOUBLE');
fs.writeFileSync(D + 'index.json', JSON.stringify(idx, null, 1));
const S = JSON.parse(fs.readFileSync(D + 'sujets.json'));
const n = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").toLowerCase();
for (const a of process.argv.slice(2)) {
  const [selecteur, id] = a.split('='); if (!fs.existsSync(D + id + '.json')) { console.log('ABSENT', id); continue; }
  const parVideo = selecteur.startsWith('video:');
  const s = parVideo
    ? S.sujets.filter((x) => x.video === selecteur.slice('video:'.length))
    : S.sujets.filter((x) => n(x.sujet).startsWith(n(selecteur)));
  if (!s.length) console.log('SUJET INTROUVABLE', selecteur);
  for (const x of s) { x.etat = 'fait'; x.article = id; }
}
fs.writeFileSync(D + 'sujets.json', JSON.stringify(S, null, 1));
console.log('articles', idx.length, '· sujets faits', S.sujets.filter((x) => x.etat === 'fait').length, '/', S.sujets.length);
