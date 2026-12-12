#!/usr/bin/env node
'use strict';
/*
 * Construit la version publique (statique) de Veille Monde dans un dossier, par défaut
 * `_site/`, pour GitHub Pages. La copie publiée ne contient jamais les annotations
 * personnelles (data/perso.json) : elle reprend le registre, les dossiers, les pistes,
 * les synthèses et le journal, et marque la page comme « Version publique ».
 *
 *   node outils/publier.js [dossier-de-sortie]
 */

const fs = require('fs');
const path = require('path');
const { Depot } = require('../lib/depot');
const { indexActualites } = require('../lib/actualites');

const racine = path.join(__dirname, '..');
const sortie = path.resolve(process.argv[2] || path.join(racine, '_site'));

const depot = new Depot(path.join(racine, 'data'));
const instantane = depot.instantane();
instantane.perso = {};
instantane.public = true;

fs.rmSync(sortie, { recursive: true, force: true });
fs.mkdirSync(path.join(sortie, 'data'), { recursive: true });
fs.copyFileSync(path.join(racine, 'index.html'), path.join(sortie, 'index.html'));
fs.copyFileSync(path.join(racine, 'veille.html'), path.join(sortie, 'veille.html'));
fs.cpSync(path.join(racine, 'assets'), path.join(sortie, 'assets'), { recursive: true });
fs.copyFileSync(path.join(racine, 'data', 'videos-fr.json'), path.join(sortie, 'data', 'videos-fr.json'));
// Articles d'histoire : publiés tels quels.
if (fs.existsSync(path.join(racine, 'data', 'histoire'))) fs.cpSync(path.join(racine, 'data', 'histoire'), path.join(sortie, 'data', 'histoire'), { recursive: true });
// Enquêtes sur demande : publiées telles quelles.
if (fs.existsSync(path.join(racine, 'data', 'demandes'))) fs.cpSync(path.join(racine, 'data', 'demandes'), path.join(sortie, 'data', 'demandes'), { recursive: true });
fs.writeFileSync(
  path.join(sortie, 'data', 'data.js'),
  '/* Fichier généré automatiquement — version publique, sans annotations personnelles. */\n' +
    'window.VEILLE_DONNEES = ' +
    JSON.stringify(instantane) +
    ';\n'
);
// Signaux du collecteur (« En direct »), s'ils sont disponibles.
const signaux = path.resolve(process.env.VM_FLUX || path.join(racine, 'data', 'flux', 'etat'), 'signaux.json');
const avecSignaux = fs.existsSync(signaux);
if (avecSignaux) fs.copyFileSync(signaux, path.join(sortie, 'data', 'flux.json'));
const redaction = path.join(racine, 'data', 'actualites');
const dossierActualites = path.join(sortie, 'data', 'actualites');
fs.mkdirSync(dossierActualites, { recursive: true });
const actualites = indexActualites(redaction);
if (fs.existsSync(redaction)) fs.cpSync(redaction, dossierActualites, { recursive: true });
fs.writeFileSync(path.join(dossierActualites, 'index.json'), JSON.stringify(actualites));
// Dossiers politiques : même format que les actualités.
const redactionPolitique = path.join(racine, 'data', 'politique');
const dossierPolitique = path.join(sortie, 'data', 'politique');
fs.mkdirSync(dossierPolitique, { recursive: true });
const politique = indexActualites(redactionPolitique);
if (fs.existsSync(redactionPolitique)) fs.cpSync(redactionPolitique, dossierPolitique, { recursive: true });
fs.writeFileSync(path.join(dossierPolitique, 'index.json'), JSON.stringify(politique));
// Mythes et légendes : même format que les actualités.
const redactionMythes = path.join(racine, 'data', 'mythes');
const dossierMythes = path.join(sortie, 'data', 'mythes');
fs.mkdirSync(dossierMythes, { recursive: true });
const mythes = indexActualites(redactionMythes);
if (fs.existsSync(redactionMythes)) fs.cpSync(redactionMythes, dossierMythes, { recursive: true });
fs.writeFileSync(path.join(dossierMythes, 'index.json'), JSON.stringify(mythes));
fs.writeFileSync(path.join(sortie, '.nojekyll'), '');

// Pages d'aperçu : une vraie adresse par article, avec les balises Open Graph lues par
// les robots des réseaux et des messageries (ils n'exécutent pas le JavaScript et ne
// voient jamais ce qui suit le « # »). Le lecteur est aussitôt renvoyé vers l'article.
const SITE = (process.env.SITE_URL || 'https://sourcedepoque.ca').replace(/\/$/, '');
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const court = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)) + '…'; };
function apercu(prefixe, e) {
  if (!e || !/^[a-z0-9-]+$/.test(e.id || '')) return 0;
  const chemin = prefixe + 'a/' + e.id + '/';
  const retour = '../'.repeat(chemin.split('/').length - 1) + '#/' + chemin.slice(0, -1);
  const url = SITE + '/' + chemin;
  // Les images hébergées ailleurs (Wikimedia) refusent souvent les robots d'aperçu : on sert alors
  // une vignette locale (outils/og-images.js), quand elle existe.
  const locale = ['jpg', 'png'].map((x) => 'data/histoire/images/apercu/' + e.id + '.' + x).find((f) => fs.existsSync(path.join(racine, f)));
  if (locale && /^https?:\/\//.test(e.image || '')) e = Object.assign({}, e, { image: locale });
  const image = typeof e.image === 'string' && e.image ? (/^https?:\/\//.test(e.image) ? e.image : SITE + '/' + e.image.replace(/^\/+/, '')) : '';
  const titre = esc(e.titre), desc = esc(court(e.chapeau, 220));
  const html = `<!doctype html>
<html lang="fr-CA">
<head>
<meta charset="utf-8" />
<title>${titre} — Source d'époque</title>
<meta name="description" content="${desc}" />
<link rel="canonical" href="${esc(url)}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Source d'époque" />
<meta property="og:locale" content="fr_CA" />
<meta property="og:title" content="${titre}" />
<meta property="og:description" content="${desc}" />
<meta property="og:url" content="${esc(url)}" />
${image ? `<meta property="og:image" content="${esc(image)}" />
<meta name="twitter:image" content="${esc(image)}" />
` : ''}<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />
<meta name="twitter:title" content="${titre}" />
<meta name="twitter:description" content="${desc}" />
<script>location.replace(${JSON.stringify(retour)});</script>
</head>
<body><p><a href="${esc(retour)}">${titre}</a></p></body>
</html>
`;
  fs.mkdirSync(path.join(sortie, chemin), { recursive: true });
  fs.writeFileSync(path.join(sortie, chemin, 'index.html'), html);
  return 1;
}
const indexHistoire = path.join(racine, 'data', 'histoire', 'index.json');
let apercus = 0;
if (fs.existsSync(indexHistoire)) for (const e of JSON.parse(fs.readFileSync(indexHistoire, 'utf8'))) apercus += apercu('', e);
for (const e of actualites) apercus += apercu('actualites/', e);
for (const e of politique) apercus += apercu('politique/', e);
for (const e of mythes) apercus += apercu('mythes/', e);

// Version dans chaque adresse : le navigateur ne sert jamais un vieux programme.
const version = Date.now().toString(36);
for (const nom of ['index.html', 'veille.html']) {
  const page = path.join(sortie, nom);
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(/(assets[/][a-z-]+[.](?:js|css))"/g, '$1?v=' + version + '"'));
}

console.log(
  `Version publique construite dans ${path.relative(racine, sortie) || sortie} : ` +
    `${instantane.evenements.length} événement(s), ${instantane.dossiers.length} dossier(s), ${apercus} page(s) d'aperçu.`
);
