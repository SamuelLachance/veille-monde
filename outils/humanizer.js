#!/usr/bin/env node
'use strict';
/*
 * Contrôle Humanizer-FR : repère les marques certaines décrites dans ../Humanizer-FR/SKILL.md.
 * Il ne remplace pas la réécriture par le skill; il empêche d'importer un texte qui ne l'a pas suivie.
 *   node outils/humanizer.js            tout le registre
 *   node outils/humanizer.js f.json     un fichier à importer
 */
const fs = require('fs');
const path = require('path');
const sep = "['’]";
const REGLES = [
  ['A1 artefact', /oaicite|utm_source=chatgpt|\[cite:|【\d+†|\[Votre nom\]/i],
  ['A4 reste de conversation', new RegExp('espère que cela vous|souhaitez-vous que je|n' + sep + 'hésitez pas à', 'i')],
  ['A6 spéculation vide', /selon les informations disponibles/i],
  ['L1 cliché', new RegExp('joue(?:nt)? un rôle (?:clé|crucial|essentiel)|en constante évolution|à l' + sep + 'ère (?:du numérique|numérique)|s' + sep + 'inscri(?:t|vent) dans (?:un|une) (?:contexte|dynamique)', 'i')],
  ['L4 faux soutenu', new RegExp('s' + sep + 'avère(?:nt)? être|force est de constater', 'i')],
  ['C1 calque', new RegExp('(?:fait|faire|font) du sens|en termes de|adresser (?:ce|un|le) problème|délivrer un message', 'i')],
  ['S2 contraste', new RegExp('non seulement[^.]{1,120}mais (?:aussi|également)|ce n' + sep + 'est pas (?:seulement|juste) ', 'i')],
  ['R1 cheville', new RegExp('il (?:est important|convient|est à noter|faut noter) (?:de noter|de souligner|de rappeler|que)|à noter :|il est intéressant de', 'i')],
  ['R9 conclusion creuse', new RegExp('l' + sep + 'avenir (?:nous )?(?:dira|s' + sep + 'annonce)|reste à voir si', 'i')],
  ['F3 source vague', /\bdes (?:études|experts|observateurs) (?:montrent|estiment|affirment)\b/i],
  ['M mise en forme', /\*\*[^*]+\*\*|\p{Extended_Pictographic}/u],
  ['T3 majuscule sans accent', /\b(?:Etat|Etats|Ecole|Elysée|Eglise)\b/]
];
// Une citation reste telle quelle : le style appartient à la personne citée.
const sansCitations = (t) => String(t || '').replace(/«[^»]*»/g, '« »');
// SIGLE : « selon la CBC », « le FBI dit », jamais « selon CBC » ni « FBI dit ».
const SIGLES = 'CBC|CTV|FBI|CIA|NSA|CISA|DOJ|USDA|NASA|GRC|SCRS|CST|ASFC|CRTC|OSSNR|SPVM|SQ|DGSI|DGSE|ANSSI|SGDSN|DRSD|AP|AFP|ONU|OTAN|UE|RSF|HRW|UNN|TASS|NBC|RFI|RT|CGTN|LFI|HAYI|TCL|NEXCOL|WTOP|CP24|PAX|MAPNA|DARC|NCIC|GAO|ODNI|NGA|CENTCOM|SOUTHCOM|NORAD|FSB|GRU|SVR|CGRI|MSS|MOIS';
const RE_SIGLE = new RegExp('(?:^|[.:!?]\\s+|\\n|(?:^|\\s)(?:selon|par|avec|contre|pour|et|de|à|dit|rapporte|révèle|cite|poursuit)\\s+)(' + SIGLES + ')(?![\\w-])');
exports.controler = (e) => {
  const d = [];
  const s = RE_SIGLE.exec(sansCitations(e.tweet).replace(/\([^)]*\)/g, ''));
  if (s) d.push('tweet : sigle sans article (« ' + s[0].trim() + ' ») : écrire « le », « la » ou « l’ »');
  if (/mon avis|➡|théories*:/iu.test(e.tweet || '')) d.push('tweet : opinion interdite, rien que des faits');
  // Tweet anglais : mêmes règles de neutralité que le français.
  if (/(in my (view|opinion)|i think|we think|theory:|clearly|obviously|shocking|outrageous)|➡/iu.test(e.tweetEn || '')) d.push('tweetEn : opinion ou ton orienté interdit, rien que des faits');
  if ((e.tweetEn || '').length > 280) d.push('tweetEn : plus de 280 caractères');
  for (const champ of ['resume', 'details', 'tweet', 'anomalies', 'hypotheses']) {
    for (const t0 of [].concat(e[champ] || [])) {
      // Dans un tweet, l'en-tête « drapeaux + œil » et la flèche finale font partie du style.
      const t = champ === 'tweet' ? String(t0).replace(/\u{1F441}\uFE0F?|\u27A1\uFE0F?/gu, '') : t0;
      for (const [nom, re] of REGLES) {
        const m = re.exec(sansCitations(t));
        if (m) d.push(`${champ} : ${nom} (« ${m[0]} »)`);
      }
    }
  }
  return d;
};
if (require.main === module) {
  const f = process.argv[2];
  const dossier = path.join(__dirname, '..', 'data', 'evenements');
  const fichiers = f ? [f] : fs.readdirSync(dossier).filter((x) => /^\d{4}\.json$/.test(x)).map((x) => path.join(dossier, x));
  let n = 0;
  let k = 0;
  for (const x of fichiers) for (const e of JSON.parse(fs.readFileSync(x, 'utf8')).evenements) {
    n++;
    for (const p of exports.controler(e)) { k++; console.log(`${e.id} — ${p}`); }
  }
  // Une même photo ne sert jamais à deux fiches.
  const photos = new Map();
  for (const x of fichiers) for (const e of JSON.parse(fs.readFileSync(x, 'utf8')).evenements) {
    if (!e.image) continue;
    if (photos.has(e.image.page)) { k++; console.log(`${e.id} — photo déjà utilisée par ${photos.get(e.image.page)}`); } else photos.set(e.image.page, e.id);
  }
  console.log(`Humanizer-FR : ${n} fiche(s), ${k} marque(s).`);
  process.exit(k ? 1 : 0);
}
