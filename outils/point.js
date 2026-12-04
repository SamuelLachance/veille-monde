#!/usr/bin/env node
'use strict';
/*
 * Point de lecture fixe, dans un pays : lit seulement les sources de ce pays qui ne répondent pas à GitHub.
 * Même nom de robot, robots.txt respecté. Un site qui refuse (403, 401, 429, 451, coupure, captcha) n'est jamais repris ici.
 *   node outils/point.js --pays allemagne [--essai]
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const racine = path.join(__dirname, '..');
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };
const pays = arg('pays');
const essai = process.argv.includes('--essai');
const config = JSON.parse(fs.readFileSync(path.join(racine, 'data/flux/sources.json'), 'utf8'));
if (!/^[a-z-]+$/.test(pays) || !config.sources.some((s) => s.pays === pays)) throw new Error('Pays inconnu : ' + pays);
// Silence du réseau seulement. Une coupure (ECONNRESET) ou un code de refus compte comme un refus.
const MUET = /CONNECT_TIMEOUT|ETIMEDOUT|délai dépassé|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH/;
const etat = path.join(racine, 'data', 'flux', 'point-' + pays);

(async () => {
  const r = await fetch('https://raw.githubusercontent.com/SamuelLachance/veille-monde/flux/signaux.json', { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('état principal illisible : ' + r.status);
  const muettes = new Set((await r.json()).sources.filter((s) => s.pays === pays && s.erreur && MUET.test(s.erreur)).map((s) => s.id));
  // Une source déjà reprise ici y reste; un refus vu d'ici l'exclut pour toujours.
  const suivi = path.join(etat, 'suivi.json');
  const m = fs.existsSync(suivi) ? JSON.parse(fs.readFileSync(suivi, 'utf8')) : { reprises: [], refus: [] };
  const ids = [...new Set([...m.reprises, ...muettes])].filter((i) => !m.refus.includes(i));
  console.log(`${pays} : ${ids.length} source(s) à lire d'ici : ${ids.join(', ')}`);
  if (essai || !ids.length) return;
  fs.mkdirSync(etat, { recursive: true });
  execFileSync(process.execPath, [path.join(__dirname, 'collecter.js'), '--ids', ids.join(','), '--etat', etat, '--minutes', '4', '--max-pages', '100'], { stdio: 'inherit' });
  const apres = JSON.parse(fs.readFileSync(path.join(etat, 'signaux.json'), 'utf8')).sources;
  m.reprises = apres.filter((s) => s.succes).map((s) => s.id);
  m.refus = [...new Set([...m.refus, ...apres.filter((s) => s.erreur && /HTTP 4(01|03|29|51)|robots|ECONNRESET|captcha/i.test(s.erreur)).map((s) => s.id)])];
  fs.writeFileSync(suivi, JSON.stringify(m));
})().catch((e) => { console.error(e.message); process.exit(1); });
