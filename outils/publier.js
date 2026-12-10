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
fs.writeFileSync(path.join(sortie, '.nojekyll'), '');

// Version dans chaque adresse : le navigateur ne sert jamais un vieux programme.
const version = Date.now().toString(36);
for (const nom of ['index.html', 'veille.html']) {
  const page = path.join(sortie, nom);
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(/(assets[/][a-z-]+[.](?:js|css))"/g, '$1?v=' + version + '"'));
}

console.log(
  `Version publique construite dans ${path.relative(racine, sortie) || sortie} : ` +
    `${instantane.evenements.length} événement(s), ${instantane.dossiers.length} dossier(s).`
);
