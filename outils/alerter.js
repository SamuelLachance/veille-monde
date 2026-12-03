#!/usr/bin/env node
'use strict';
/*
 * Alerte téléphone : commente le fil « Alertes » du dépôt en mentionnant son propriétaire
 * quand un rapport prioritaire apparaît. Utilisé par .github/workflows/releve.yml.
 *   node outils/alerter.js dossier-etat [--essai]
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const dossier = process.argv[2];
const essai = process.argv.includes('--essai');
const depot = process.env.GITHUB_REPOSITORY;
const proprietaire = depot.split('/')[0];
const TITRE = 'Alertes : rapports prioritaires';
const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8' }).trim();

const fEtat = path.join(dossier, 'etat.json');
const etat = JSON.parse(fs.readFileSync(fEtat, 'utf8'));
const signaux = JSON.parse(fs.readFileSync(path.join(dossier, 'signaux.json'), 'utf8')).signaux;
const premier = !Array.isArray(etat.alertes);
const deja = new Set(etat.alertes || []);
const limite = new Date(Date.now() - 36 * 36e5).toISOString();
const prio = signaux.filter((s) => s.niveau === 'prioritaire');
const neufs = premier ? [] : prio.filter((s) => !deja.has(s.id) && !s.registre && s.date >= limite);

// Le titre vient d'un site externe : ni mention, ni mise en forme, ni lien caché.
const propre = (t) => String(t).replace(/[@#<>[\]()`*_~|\\!]/g, ' ').replace(/https?:\S+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
const lien = (u) => (/^https?:\/\/[^\s<>()]+$/.test(u) ? `<${u}>` : '');

if (neufs.length || essai) {
  let numero = gh('issue', 'list', '-R', depot, '--state', 'open', '--search', `"${TITRE}" in:title`, '--json', 'number,title', '--jq', `[.[]|select(.title=="${TITRE}")][0].number // empty`);
  if (!numero) numero = gh('issue', 'create', '-R', depot, '--title', TITRE, '--body', 'Messages automatiques. Rapports officiels non vérifiés; toute personne nommée est présumée innocente.').split('/').pop();
  const lignes = neufs.slice(0, 5).map((s) => `- ${propre(s.titre)} (${propre(s.service)}) ${lien(s.lien)}`);
  if (neufs.length > 5) lignes.push(`- et ${neufs.length - 5} autres sur le site.`);
  const texte = essai && !neufs.length ? 'Essai : les alertes fonctionnent.' : `${neufs.length} rapport(s) prioritaire(s), non vérifié(s) :\n\n${lignes.join('\n')}`;
  gh('issue', 'comment', numero, '-R', depot, '--body', `@${proprietaire} ${texte}`);
  console.log(`Alerte envoyée (${neufs.length}).`);
}
// Marqué seulement après l'envoi : un échec sera réessayé au prochain relevé.
etat.alertes = [...new Set([...deja, ...prio.map((s) => s.id)])].slice(-3000);
fs.writeFileSync(fEtat, JSON.stringify(etat) + '\n');
