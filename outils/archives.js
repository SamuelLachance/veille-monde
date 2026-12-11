/* Accès aux archives par leurs services officiels (API publiques), sous le nom du robot.
 * Gallica (BnF) bloque la navigation automatique des pages, mais ouvre ses API documentées :
 * SRU (recherche), ContentSearch (recherche dans un document), ALTO (texte OCR), IIIF (images).
 *
 *   node outils/archives.js cherche "requête" [n]           recherche Gallica (tous documents)
 *   node outils/archives.js presse "requête" [n]            recherche limitée à la presse (fascicules)
 *   node outils/archives.js dans <ark> "mot"                pages d'un document où le mot apparaît, avec extraits
 *   node outils/archives.js texte <ark> <page>              texte OCR d'une page (ALTO)
 *   node outils/archives.js image <ark> <page> <fichier.jpg> image d'une page (IIIF), pour la regarder
 *   node outils/archives.js notice <ark>                    titre, date, auteur, nombre de pages
 *   node outils/archives.js numeros <cb…> <année>           numéros d'un journal pour une année (ark de chaque numéro)
 *   node outils/archives.js ia "requête" [n]
 *   node outils/archives.js nz "requête" [n]                 presse de Nouvelle-Zélande (Papers Past) : texte complet des articles, via l'API DigitalNZ
 *   node outils/archives.js europeana "requête" [n]          Europeana (bibliothèques et archives d'Europe), API publique
 *   node outils/archives.js ws-texte "Titre exact de la page" [fr]   (recherche Wikisource désactivée : robots.txt)                recherche Internet Archive (textes)
 * <ark> : bpt6k1157059k ou ark:/12148/bpt6k1157059k. Lien lisible à citer : https://gallica.bnf.fr/ark:/12148/<ark>/f<page>.item
 */
'use strict';
const fs = require('fs');
const UA = 'VeilleMonde-collecteur/1.0 (+https://sourcedepoque.ca)';
const G = 'https://gallica.bnf.fr';

// curl (présent sur Windows) : même nom de robot, et ses connexions sont acceptées par les services de Gallica.
async function lire(url, binaire) {
  const cp = require('child_process');
  const SEP = '##CODE##';
  for (let essai = 0; essai < 3; essai++) {
    let out = null;
    try {
      out = cp.execFileSync('curl', ['-s', '-g', '-L', '-m', '60', '-A', UA, '-w', SEP + '%{http_code}', url], { maxBuffer: 2e8 });
    } catch (e) { out = null; }
    if (out) {
      const i = out.lastIndexOf(SEP);
      const code = +out.subarray(i + SEP.length).toString();
      const corps = out.subarray(0, i);
      if (code >= 200 && code < 300) return binaire ? corps : corps.toString('utf8');
      if (code !== 429 && code < 500) throw new Error('réponse ' + code + ' : ' + url);
    }
    await new Promise((ok) => setTimeout(ok, 3000 * (essai + 1)));
  }
  throw new Error('service indisponible : ' + url);
}
const ark = (a) => String(a || '').replace(/^.*?(bpt6k\w+|btv1b\w+|cb\w+).*$/, '$1');
const balise = (x, nom) => [...x.matchAll(new RegExp(`<${nom}[^>]*>([\\s\\S]*?)</${nom}>`, 'g'))].map((m) => m[1].trim());
const net = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;/g, '&');

async function cherche(q, n, presse) {
  const cql = `gallica all "${q.replace(/"/g, '')}"` + (presse ? ' and dc.type all "fascicule"' : '');
  const x = await lire(`${G}/SRU?operation=searchRetrieve&version=1.2&maximumRecords=${n || 15}&query=${encodeURIComponent(cql)}`);
  console.log('Résultats :', (balise(x, 'srw:numberOfRecords')[0] || '?'));
  for (const rec of balise(x, 'srw:record')) {
    const id = (balise(rec, 'dc:identifier').find((s) => s.includes('ark:')) || '');
    console.log(`- ${ark(id)} | ${net(balise(rec, 'dc:title')[0] || '')} | ${balise(rec, 'dc:date')[0] || ''} | ${net(balise(rec, 'dc:creator')[0] || '')} | ${balise(rec, 'dc:type')[0] || ''}`);
  }
}
async function dans(a, mot) {
  const x = await lire(`${G}/services/ContentSearch?ark=${ark(a)}&query=${encodeURIComponent(mot)}`);
  for (const it of balise(x, 'item')) {
    const p = (balise(it, 'p_id')[0] || '').replace('PAG_', '');
    console.log(`page ${p} : ${net(net(balise(it, 'content')[0] || '')).slice(0, 400)}`);
  }
}
async function texte(a, page) {
  const x = await lire(`${G}/RequestDigitalElement?O=${ark(a)}&E=ALTO&Deb=${page || 1}`);
  const lignes = balise(x, 'TextLine').map((l) => [...l.matchAll(/CONTENT="([^"]*)"/g)].map((m) => net(m[1])).join(' '));
  console.log(lignes.join('\n'));
  console.log(`\nLien : ${G}/ark:/12148/${ark(a)}/f${page || 1}.item`);
}
async function image(a, page, f) {
  fs.writeFileSync(f, await lire(`${G}/iiif/ark:/12148/${ark(a)}/f${page || 1}/full/1400,/0/native.jpg`, true));
  console.log('Image écrite :', f);
}
async function notice(a) {
  const x = await lire(`${G}/services/OAIRecord?ark=${ark(a)}`);
  for (const k of ['dc:title', 'dc:creator', 'dc:date', 'dc:publisher', 'dc:source', 'dc:rights']) for (const v of balise(x, k)) console.log(k.slice(3) + ' : ' + net(v));
  const p = await lire(`${G}/services/Pagination?ark=${ark(a)}`);
  console.log('pages : ' + (balise(p, 'nbVueImages')[0] || '?'));
}
async function numeros(a, an) {
  const x = await lire(G + '/services/Issues?ark=ark:/12148/' + ark(a) + '/date&date=' + an);
  for (const m of x.matchAll(/<issue[^>]*ark="([^"]+)"[^>]*>([^<]*)<\/issue>/g)) console.log(m[1] + ' | ' + m[2]);
}
async function nz(q, n) {
  const j = JSON.parse(await lire('https://api.digitalnz.org/records.json?text=' + encodeURIComponent(q) + '&and[primary_collection][]=Papers%20Past&per_page=' + (n || 10) + '&fields=title,date,landing_url,fulltext'));
  console.log('Résultats : ' + j.search.result_count);
  for (const r of j.search.results) console.log('\n- ' + r.title + ' | ' + (r.date || [''])[0] + ' | ' + r.landing_url + '\n  ' + String(r.fulltext || '').slice(0, 1500));
}
async function europeana(q, n) {
  const j = JSON.parse(await lire('https://api.europeana.eu/record/v2/search.json?wskey=api2demo&rows=' + (n || 10) + '&query=' + encodeURIComponent(q)));
  console.log('Résultats : ' + j.totalResults);
  for (const r of j.items || []) console.log('- ' + (r.title || [''])[0] + ' | ' + (r.year || [''])[0] + ' | ' + (r.dataProvider || [''])[0] + ' | ' + (r.rights || [''])[0] + ' | ' + r.guid + (r.edmIsShownBy ? ' | média : ' + r.edmIsShownBy[0] : ''));
}
// Wikisource : le robots.txt de Wikimedia interdit le chemin /w/ (API et recherche) aux robots.
// La recherche est donc désactivée ; le texte d'une page connue se lit par son adresse publique /wiki/.
async function wikisource() {
  console.log('Recherche Wikisource désactivée (robots.txt : /w/ interdit). Utiliser « cherche », « ia » ou « europeana », puis « ws-texte » avec le titre exact de la page.');
}
async function wsTexte(t, l) {
  const url = 'https://' + (l || 'fr') + '.wikisource.org/wiki/' + encodeURIComponent(t.replace(/ /g, '_'));
  const page = await lire(url);
  const d = page.indexOf('mw-parser-output'), f = page.indexOf('printfooter');
  const corps = (d >= 0 ? page.slice(page.indexOf('>', d) + 1, f > d ? f : undefined) : page).replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
  console.log(net(corps).replace(/\n{3,}/g, '\n\n'));
  console.log('\nLien : ' + url);
}
async function ia(q, n) {
  const j = JSON.parse(await lire(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(q + ' AND mediatype:texts')}&fl[]=identifier&fl[]=title&fl[]=date&fl[]=creator&rows=${n || 15}&output=json`));
  for (const d of j.response.docs) console.log(`- ${d.identifier} | ${d.title} | ${d.date || ''} | ${[].concat(d.creator || []).join(', ')}  →  https://archive.org/details/${d.identifier} (texte : https://archive.org/stream/${d.identifier}/${d.identifier}_djvu.txt)`);
}

const [cmd, a, b, c] = process.argv.slice(2);
const actions = { cherche: () => cherche(a, b), presse: () => cherche(a, b, true), dans: () => dans(a, b), texte: () => texte(a, b), image: () => image(a, b, c), notice: () => notice(a), numeros: () => numeros(a, b), ia: () => ia(a, b), nz: () => nz(a, b), europeana: () => europeana(a, b), wikisource: () => wikisource(a, b), 'ws-texte': () => wsTexte(a, b) };
if (!actions[cmd]) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); process.exit(1); }
actions[cmd]().catch((e) => { console.error('Erreur :', e.message); process.exit(1); });
