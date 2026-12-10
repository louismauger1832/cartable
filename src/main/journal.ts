import { app } from 'electron'
import { join } from 'node:path'
import log from 'electron-log/main'

/** Journal de l'appli : %APPDATA%\Cartable\logs\main.log (rotation à 2 Mo). */
// Chemin fixe (même en mode capture, où userData est déplacé dans un dossier temporaire).
log.transports.file.resolvePathFn = () => join(app.getPath('appData'), 'Cartable', 'logs', 'main.log')
log.transports.file.level = 'info'
log.transports.file.maxSize = 2 * 1024 * 1024
log.transports.console.level = 'info'
log.errorHandler.startCatching({ showDialog: false })

export default log
