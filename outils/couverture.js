#!/usr/bin/env node
'use strict';
/* Grille : pour chaque pays et chaque fonction, combien de sources répondent. Lit l'état public du robot. */
const fs = require('fs');
const path = require('path');
const racine = path.join(__dirname, '..');
const F = {
  gouvernement: /gouvern|govern|présid|presid|premier min|prime min|primature|chancell|élysée|elysee|kremlin|maison.blanche|white house|bundesregierung|cabinet|diwan|royal court|agence de presse|\b(aps|map|tap|spa|qna|wam|wafa|nna|anadolu|tass|ritzau)\b/i,
  diplomatie: /affaires étrang|foreign|diplomat|auswärtig|esteri|utenriks|utrikes|ambassad|\bmfa\b|mofa|\bmid\b|state department|affaires mondiales|\bfcdo\b/i,
  defense: /défense|defen[cs]e|armée|army|navy|marine|air force|forces arm|militair|military|bundeswehr|état-major|forsvar|försvar|puolustus|pentagon|garde.?côt|coast guard|\bnato\b|otan/i,
  police: /police|polic|polizei|polis|poliisi|politi|gendarm|carabin|mvd|sûreté|\bgrc\b|rcmp|sheriff|garde nationale|intérieur|interior/i,
  justice: /procur|prosecut|parquet|tribunal|court|cour |justice|attorney|staatsanwalt|gericht|judic|enquête \(/i,
  renseignement: /renseign|intelligen|sécurité intér|state security|\b(scrs|csis|dgsi|sbu|gur|fsb|bfv|abw|pst|säpo|sapo|supo|pet|shin bet|mossad|dst|dni|cia|nsa|aise|aisi)\b|verfassungsschutz|security service/i,
  cyber: /cyber|\bcert\b|cert-|\bcsirt|anssi|\bncsc|\bbsi\b|\bcisa\b/i,
  parlement: /parlement|parliament|sénat|senat|assembl|bundestag|bundesrat|knesset|congr|chambre|house of|douma|duma|riksdag|storting|folketing|eduskunta|sejm|rada|majlis|choura|tbmm|comité|committee/i,
  frontieres: /douan|custom|front|border|zoll|migration|granic/i,
  finances: /banque cent|central bank|bank of|sanction|trésor|treasury|financ|anti.?blanch|\b(ofac|tracfin|canafe|fintrac|bafin|masak)\b|régulat/i,
  urgence: /protection civile|civil (protection|defen)|secours|urgence|emergency|pompier|\b(mtchs|dsns|afad|fema|msb)\b|sécurité publique|public safety|beredskap/i,
  controle: /cour des comptes|audit|vérificat|ombuds|comptes|rechnungshof|inspect|accountab|protection des données|privacy|élector|election/i
};
(async () => {
  const r = await fetch('https://raw.githubusercontent.com/SamuelLachance/veille-monde/flux/signaux.json');
  const etat = new Map((await r.json()).sources.map((s) => [s.id, s]));
  const chaines = JSON.parse(fs.readFileSync(path.join(racine, 'data/flux/chaines.json'), 'utf8')).filter((c) => c.nature === 'officiel').map((c) => ({ id: 'tg-' + c.chaine.toLowerCase(), nom: c.nom, pays: c.pays, url: c.chaine, tg: true }));
  const src = JSON.parse(fs.readFileSync(path.join(racine, 'data/flux/sources.json'), 'utf8')).sources.filter((s) => s.actif !== false);
  const trous = {};
  for (const p of [...new Set(src.map((s) => s.pays))]) {
    const ok = src.filter((s) => s.pays === p && etat.get(s.id) && etat.get(s.id).succes && !etat.get(s.id).erreur);
    const off = ok.filter((s) => !s.media).concat(chaines.filter((c) => c.pays === p));
    const l = Object.entries(F).map(([k, re]) => [k, off.filter((s) => re.test(s.nom + ' ' + s.url)).length]);
    trous[p] = l.filter((x) => !x[1]).map((x) => x[0]);
    console.log(p.padEnd(16), 'off', String(off.length).padStart(3), 'médias', String(ok.length - ok.filter((s) => !s.media).length).padStart(3), l.map(([k, n]) => k.slice(0, 5) + ':' + n).join(' '));
  }
  console.log('TROUS', JSON.stringify(trous));
  console.log('Cases couvertes :', Object.keys(trous).length * 12 - Object.values(trous).flat().length, '/', Object.keys(trous).length * 12);
})();
