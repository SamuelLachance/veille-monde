#!/usr/bin/env node
'use strict';
// Rapport de lisibilité de tous les articles du site (indice de Flesch français, Humanizer 2.0).
// Usage : node outils/lisibilite.js [histoire|actualites|politique] [--seuil 60]
const { execFileSync } = require('child_process');
const path = require('path');
const script = path.join(__dirname, '..', '..', 'Humanizer2.0', 'scripts', 'lisibilite.js');
const args = process.argv.slice(2);
const rubriques = args.filter((a) => !a.startsWith('--') && isNaN(a));
const i = args.indexOf('--seuil');
const seuil = i >= 0 ? args[i + 1] : '60';
for (const r of rubriques.length ? rubriques : ['histoire', 'actualites', 'politique']) {
  console.log(`\n== ${r}`);
  try { process.stdout.write(execFileSync('node', [script, path.join(__dirname, '..', 'data', r), '--seuil', seuil], { encoding: 'utf8' })); }
  catch (e) { process.stdout.write(e.stdout || ''); process.stderr.write(e.stderr || ''); }
}
