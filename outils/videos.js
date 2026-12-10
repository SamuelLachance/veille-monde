#!/usr/bin/env node
'use strict';
/*
 * Repère les vidéos récentes des chaînes publiques (aperçu web de Telegram), avec leur nombre de vues.
 * Aucune vidéo n'est copiée : on garde le lien, le texte, la durée, les vues et la chaîne.
 *   node outils/videos.js [--etat dossier] [--max 60]
 */
const fs = require('fs');
const path = require('path');
const flux = require('../lib/flux');
const racine = path.join(__dirname, '..');
const option = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const dossier = path.resolve(option('etat', path.join(racine, 'data', 'flux', 'etat')));
const MAX = Number(option('max', 60));
const lire = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return d; throw e; } };
const chaines = lire(path.join(racine, 'data', 'flux', 'chaines.json'), []);
const regles = flux.compilerRegles(lire(path.join(racine, 'data', 'flux', 'regles.json'), {}));
const fichier = path.join(dossier, 'videos.json');
const base = lire(fichier, { videos: [], chaines: {} });
/* Ce qui se voit : explosion, drone, poursuite, interception... en plusieurs langues. */
const VISUEL = /explo|blast|drone|бпла|дрон|шахед|shahed|missile|raket|ракет|вибух|взрыв|strike|удар|intercept|перехват|перехоп|збит|сбит|погон|crash|пожеж|пожар|naval|navire|bateau|helico|submarin|انفجار|مسيرة|صاروخ|اعتراض|حريق|רחפן|פיצוץ|טיל|יירוט|patlama|iha|yangin/i;
const BANAL = /психолог|вітаємо|поздравля|вшанув|хвилина мовчання|минута молчания|памят|пам.ят|збір|донат|сбор|нагород|награжд|інтерв|интервью|концерт|молит|interview|ceremon|anniversa|condol|حفل|تهنئة|عزاء|راديو/i;
/* Jamais : corps, exécutions, enfants victimes. */
const CHOQUANT = /cadavre|dead bod|corpse|behead|execution|exécution|труп|тіла загиб|тела погиб|обезглав|расстрел|страт(а|и) |جثة|جثث|إعدام|גופות|ceset|infaz|18\+/i;
const nombre = (t) => { const m = /([\d.]+)\s*([KM]?)/i.exec(t || ''); return m ? Math.round(Number(m[1]) * ({ K: 1e3, M: 1e6 }[m[2].toUpperCase()] || 1)) : null; };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

function lireChaine(html, c) {
  const l = [];
  for (const bloc of html.split('tgme_widget_message_wrap').slice(1)) {
    const post = /data-post="([^"]+)"/.exec(bloc);
    if (!post) continue;
    const vues = nombre((/message_views">([^<]+)/.exec(bloc) || [])[1]);
    const texte = flux.enTexte((/class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/.exec(bloc) || [])[1] || '').slice(0, 1500);
    const date = (/<time[^>]*datetime="([^"]+)"/.exec(bloc.slice(bloc.indexOf('tgme_widget_message_date'))) || [])[1];
    const video = /tgme_widget_message_video_(?:player|wrap)/.test(bloc);
    const duree = (/message_video_duration[^>]*>([\d:]+)/.exec(bloc) || [])[1] || '';
    const transmis = /tgme_widget_message_forwarded_from/.test(bloc);
    l.push({ id: post[1], lien: 'https://t.me/' + post[1], texte, date, vues, video, duree, transmis, chaine: c.chaine, nom: c.nom, pays: c.pays, nature: c.nature });
  }
  return l;
}

(async () => {
  const file = chaines.slice().sort((a, b) => String((base.chaines[a.chaine] || {}).vu || '').localeCompare(String((base.chaines[b.chaine] || {}).vu || ''))).slice(0, MAX);
  const par = new Map(base.videos.map((v) => [v.id, v]));
  let echecs = 0;
  let lues = 0;
  // Textes des messages : le collecteur les traite comme des communiqués.
  const fichierTextes = path.join(dossier, 'telegram.json');
  const textes = lire(fichierTextes, {});
  for (const c of file) {
    // Si Telegram nous freine, on s'arrête : le prochain passage reprendra.
    if (echecs >= 3) break;
    try {
      const r = await fetch('https://t.me/s/' + encodeURIComponent(c.chaine), { headers: { 'user-agent': 'VeilleMonde-collecteur/1.0 (+https://sourcedepoque.ca)' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 429 || r.status === 403) { echecs = 3; break; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const l = lireChaine(await r.text(), c);
      lues++;
      textes[c.chaine] = l.filter((x) => x.texte && x.date && !x.transmis).map((x) => ({ lien: x.lien, texte: x.texte, date: x.date }));
      const vs = l.map((x) => x.vues).filter((x) => x != null).sort((a, b) => a - b);
      const mediane = vs.length ? vs[vs.length >> 1] : 0;
      base.chaines[c.chaine] = { vu: new Date().toISOString(), messages: l.length, mediane };
      for (const x of l) {
        if (!x.video || !x.date || Date.now() - Date.parse(x.date) > 7 * 864e5 || !x.texte || CHOQUANT.test(x.texte)) continue;
        const n = flux.noter({ titre: x.texte.slice(0, 200), texte: x.texte }, regles);
        if (n.niveau === 'jamais') continue;
        const visuel = VISUEL.test(x.texte);
        // Cérémonies, hommages, aide psychologique, entrevues, collectes : rien à voir à l'écran.
        const terne = BANAL.test(x.texte);
        if (!visuel || terne) continue;
        const s = x.duree.split(':').reduce((a, b) => a * 60 + Number(b), 0);
        const ecart = mediane && x.vues != null ? x.vues / mediane : 1;
        x.points = Math.round(Math.min(30, n.note * 3) + (visuel ? 12 : 0) + (x.nature === 'officiel' ? 15 : 0) + (x.vues == null ? 0 : x.vues < 5000 ? 20 : x.vues < 30000 ? 10 : x.vues > 200000 ? -15 : 0) + Math.min(15, Math.max(0, ecart - 1) * 8) + (s >= 5 && s <= 140 ? 8 : s > 600 ? -8 : 0) - (x.transmis ? 8 : 0));
        x.ecart = Math.round(ecart * 10) / 10;
        par.set(x.id, { ...(par.get(x.id) || {}), ...x });
      }
    } catch {
      echecs++;
      base.chaines[c.chaine] = { ...(base.chaines[c.chaine] || {}), vu: new Date().toISOString(), erreur: true };
    }
    await attendre(1800);
  }
  const limite = new Date(Date.now() - 7 * 864e5).toISOString();
  const actives = new Set(chaines.map((c) => c.chaine));
  const parChaine = {};
  const liste = [...par.values()].filter((v) => v.date >= limite.slice(0, 19) && actives.has(v.chaine) && VISUEL.test(v.texte) && !BANAL.test(v.texte)).sort((a, b) => b.points - a.points).filter((v) => (parChaine[v.chaine] = (parChaine[v.chaine] || 0) + 1) <= 5).slice(0, 300);
  fs.mkdirSync(dossier, { recursive: true });
  fs.writeFileSync(fichierTextes, JSON.stringify(textes));
  fs.writeFileSync(fichier, JSON.stringify({ genere: new Date().toISOString(), videos: liste, chaines: base.chaines }));
  console.log(`${lues} chaînes lues, ${liste.length} vidéos gardées.`);
})();
