/**
 * Génère resources/icon.png (256 px) et resources/icon.ico (16 à 256 px) à partir de resources/icon.svg.
 * Utilise Electron lui-même pour le rendu (aucune dépendance en plus) : `npm run icone`.
 */
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const dossier = join(__dirname, '..', 'resources')
const TAILLES = [16, 24, 32, 48, 64, 128, 256]

function ico(pngs) {
  // Format ICO avec des images PNG (pris en charge depuis Windows Vista).
  const entete = Buffer.alloc(6)
  entete.writeUInt16LE(0, 0)
  entete.writeUInt16LE(1, 2)
  entete.writeUInt16LE(pngs.length, 4)
  const entrees = []
  let decalage = 6 + 16 * pngs.length
  for (const { taille, donnees } of pngs) {
    const e = Buffer.alloc(16)
    e.writeUInt8(taille >= 256 ? 0 : taille, 0)
    e.writeUInt8(taille >= 256 ? 0 : taille, 1)
    e.writeUInt8(0, 2)
    e.writeUInt8(0, 3)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(donnees.length, 8)
    e.writeUInt32LE(decalage, 12)
    decalage += donnees.length
    entrees.push(e)
  }
  return Buffer.concat([entete, ...entrees, ...pngs.map((p) => p.donnees)])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const svg = readFileSync(join(dossier, 'icon.svg'), 'utf-8')
  const RENDU = 1024
  const html = `<html><body style="margin:0;background:transparent;overflow:hidden">${svg.replace(
    '<svg ',
    `<svg width="${RENDU}" height="${RENDU}" `
  )}</body></html>`
  const f = new BrowserWindow({
    width: RENDU,
    height: RENDU,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: { offscreen: true, zoomFactor: 1 }
  })
  await f.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  await new Promise((r) => setTimeout(r, 400))
  const image = await f.webContents.capturePage({ x: 0, y: 0, width: RENDU, height: RENDU })
  const pngs = TAILLES.map((taille) => ({
    taille,
    donnees: image.resize({ width: taille, height: taille, quality: 'best' }).toPNG()
  }))
  writeFileSync(join(dossier, 'icon.png'), pngs.find((p) => p.taille === 256).donnees)
  writeFileSync(join(dossier, 'icon.ico'), ico(pngs))
  console.log(`Icônes écrites dans ${dossier} (source ${image.getSize().width} px)`)
  app.quit()
})
