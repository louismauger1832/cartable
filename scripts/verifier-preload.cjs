// Garde-fou lancé après `electron-vite build` : les preloads tournent en sandbox, où `require` ne connaît que
// « electron » (et quelques modules intégrés). Un preload qui charge un autre fichier (morceau partagé, module
// externe) ne se charge pas, window.cartable manque et l'appli reste sur un écran noir (bug de la v0.4.0).
const { readdirSync, readFileSync, statSync } = require('node:fs')
const { join } = require('node:path')

const dossier = join(__dirname, '..', 'out', 'preload')
const AUTORISES = new Set(['electron', 'events', 'timers', 'url'])
const erreurs = []

for (const nom of readdirSync(dossier)) {
  const chemin = join(dossier, nom)
  if (statSync(chemin).isDirectory()) {
    erreurs.push(`dossier inattendu dans out/preload : ${nom}/ (morceaux partagés entre preloads)`)
    continue
  }
  if (!nom.endsWith('.js')) continue
  const code = readFileSync(chemin, 'utf8')
  for (const m of code.matchAll(/require\(\s*["'`]([^"'`]+)["'`]\s*\)/g)) {
    const module = m[1].replace(/^node:/, '')
    if (!AUTORISES.has(module)) erreurs.push(`${nom} charge « ${m[1]} », interdit dans un preload en sandbox`)
  }
  if (/\bimport\s*\(/.test(code)) erreurs.push(`${nom} contient un import() dynamique`)
}

if (erreurs.length > 0) {
  console.error('Preloads invalides :\n- ' + erreurs.join('\n- '))
  process.exit(1)
}
console.log('Preloads vérifiés : chacun tient en un seul fichier.')
