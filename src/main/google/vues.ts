import { Menu, WebContentsView, clipboard, shell, type BrowserWindow, type MenuItemConstructorOptions, type Session, type WebContents } from 'electron'
import { COULEURS } from '../../shared/constantes'
import { URL_CLASSROOM, URL_DRIVE, URL_GMAIL, type ActionNavigation, type EtatVue, type RectangleVue, type VueGoogle } from '../../shared/google'
import {
  cleLienPdf,
  deballerRedirection,
  deciderLien,
  domaineAutorise,
  estRefusConnexion,
  messageErreurReseau,
  ouvrableDehors,
  type DecisionLien,
  type LienPdf
} from './liens'
import log from '../journal'

// J3b : 'drive' ajouté à VueGoogle (lecteur commun) ; aucune vue web Drive n'est créée (IPC limité à estVueWeb).
const ACCUEIL: Record<VueGoogle, string> = { classroom: URL_CLASSROOM, gmail: URL_GMAIL, drive: URL_DRIVE }

/** Zone provisoire d'une vue chargée en arrière-plan (barre latérale repliée 64 px, barre de titre 40 px + barre web 36 px). */
const DECALAGE_PROVISOIRE = { x: 64, y: 76 }

interface Entree {
  id: VueGoogle
  vue: WebContentsView
  etat: EtatVue
  rect: RectangleVue | null
  /** Liens déjà vérifiés qui ne sont pas des PDF (évite de les intercepter en boucle). */
  nonPdf: Set<string>
  /** Parcours de connexion SSO en cours (parti de accounts.google.com vers le portail de l'établissement). */
  sso: boolean
}

export interface RappelsVues {
  surEtat(etat: EtatVue): void
  surTitre(vue: VueGoogle, titre: string): void
  surLienPdf(lien: LienPdf, origine: VueGoogle, urlOrigine: string): void
}

function etatInitial(id: VueGoogle): EtatVue {
  return { vue: id, phase: 'inactive', url: '', titre: '', enCours: false, peutReculer: false, peutAvancer: false }
}

/**
 * Vues web Google (WebContentsView) accrochées à la fenêtre principale.
 * Sécurité : aucun preload Cartable, pas de nodeIntegration, bac à sable, contextIsolation ; l'IPC de Cartable
 * n'est donc pas joignable depuis une page Google (et expediteurValide refuserait de toute façon leur origine).
 * Une vue est créée au premier besoin puis gardée (état de Classroom/Gmail conservé d'une page à l'autre).
 */
export class GestionnaireVues {
  private readonly entrees = new Map<VueGoogle, Entree>()

  constructor(
    private readonly fenetre: BrowserWindow,
    private readonly ses: Session,
    private readonly rappels: RappelsVues
  ) {
    // Boutons « précédent / suivant » de la souris : agissent sur la vue affichée.
    fenetre.on('app-command', (_e, commande) => {
      const active = this.active()
      if (!active) return
      if (commande === 'browser-backward') this.naviguer(active, 'retour')
      else if (commande === 'browser-forward') this.naviguer(active, 'avant')
    })
  }

  etat(id: VueGoogle): EtatVue {
    return this.entrees.get(id)?.etat ?? etatInitial(id)
  }

  /** Vue affichée (zone non nulle), s'il y en a une. */
  active(): VueGoogle | null {
    for (const e of this.entrees.values()) if (e.rect) return e.id
    return null
  }

  vueDe(wc: WebContents): VueGoogle | null {
    for (const e of this.entrees.values()) if (e.vue.webContents === wc) return e.id
    return null
  }

  /** Crée et charge la vue si besoin. */
  obtenir(id: VueGoogle): Entree {
    const existante = this.entrees.get(id)
    if (existante) return existante
    const vue = new WebContentsView({
      webPreferences: {
        session: this.ses,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false,
        spellcheck: true,
        safeDialogs: true,
        navigateOnDragDrop: false,
        // Gmail doit continuer à mettre son titre à jour (non-lus) quand sa page n'est pas affichée.
        backgroundThrottling: id !== 'gmail'
      }
    })
    vue.setBackgroundColor(COULEURS.fond)
    vue.setVisible(false)
    const [largeur, hauteur] = this.fenetre.getContentSize()
    vue.setBounds({
      x: DECALAGE_PROVISOIRE.x,
      y: DECALAGE_PROVISOIRE.y,
      width: Math.max(320, largeur - DECALAGE_PROVISOIRE.x),
      height: Math.max(240, hauteur - DECALAGE_PROVISOIRE.y)
    })
    this.fenetre.contentView.addChildView(vue)

    const entree: Entree = { id, vue, etat: { ...etatInitial(id), phase: 'chargement' }, rect: null, nonPdf: new Set(), sso: false }
    this.entrees.set(id, entree)
    this.brancher(entree)
    this.rappels.surEtat(entree.etat)
    void vue.webContents.loadURL(ACCUEIL[id]).catch(() => undefined) // l'échec arrive aussi par did-fail-load
    return entree
  }

  /** Place la vue (zone en pixels CSS de la fenêtre) ou la cache. Une seule vue visible à la fois. */
  disposer(id: VueGoogle, rect: RectangleVue | null): void {
    const e = rect ? this.obtenir(id) : this.entrees.get(id)
    if (!e) return
    e.rect = rect
    if (rect) {
      for (const autre of this.entrees.values()) {
        if (autre !== e && autre.rect) {
          autre.rect = null
          this.appliquer(autre)
        }
      }
    }
    this.appliquer(e)
  }

  naviguer(id: VueGoogle, action: ActionNavigation): void {
    const e = this.entrees.get(id)
    if (!e) return
    const wc = e.vue.webContents
    const h = wc.navigationHistory
    if (action === 'retour' && h.canGoBack()) h.goBack()
    else if (action === 'avant' && h.canGoForward()) h.goForward()
    else if (action === 'recharger') wc.reload()
    else if (action === 'accueil') void wc.loadURL(ACCUEIL[id]).catch(() => undefined)
  }

  /** Après une erreur ou un refus : la vue repasse en chargement (cachée) et recharge. */
  reessayer(id: VueGoogle): void {
    const e = this.entrees.get(id)
    if (!e) {
      this.obtenir(id)
      return
    }
    const derniere = e.etat.url && domaineAutorise(e.etat.url) && !estRefusConnexion(e.etat.url) ? e.etat.url : ACCUEIL[id]
    this.maj(e, { phase: 'chargement', erreur: undefined })
    void e.vue.webContents.loadURL(derniere).catch(() => undefined)
  }

  /** Charge une adresse dans la vue sans l'intercepter (lien Drive vérifié : ce n'est pas un PDF). */
  chargerSansIntercepter(id: VueGoogle, lien: LienPdf, url: string): void {
    const e = this.obtenir(id)
    e.nonPdf.add(cleLienPdf(lien))
    if (domaineAutorise(url)) void e.vue.webContents.loadURL(url).catch(() => undefined)
    else if (ouvrableDehors(url)) void shell.openExternal(url)
  }

  urlCourante(id: VueGoogle): string | null {
    const e = this.entrees.get(id)
    return e ? e.vue.webContents.getURL() || null : null
  }

  /** Image de la vue affichée (JPEG en data URL), pour la « geler » sous la barre latérale dépliée. */
  async capturer(id: VueGoogle): Promise<string | null> {
    const e = this.entrees.get(id)
    if (!e || !e.rect || e.etat.phase !== 'prete') return null
    try {
      const image = await e.vue.webContents.capturePage()
      if (image.isEmpty()) return null
      return `data:image/jpeg;base64,${image.toJPEG(82).toString('base64')}`
    } catch {
      return null
    }
  }

  /** Après la déconnexion : chaque vue existante repart de son accueil (qui mène à la connexion Google). */
  toutRecharger(): void {
    for (const e of this.entrees.values()) {
      e.nonPdf.clear()
      this.maj(e, { phase: 'chargement', erreur: undefined, titre: '' })
      e.vue.webContents.navigationHistory.clear()
      void e.vue.webContents.loadURL(ACCUEIL[e.id]).catch(() => undefined)
    }
  }

  // ---------------------------------------------------------------------------------------------------------------

  private appliquer(e: Entree): void {
    if (this.fenetre.isDestroyed()) return
    const visible = e.rect !== null && e.etat.phase === 'prete'
    if (e.rect) e.vue.setBounds(e.rect)
    e.vue.setVisible(visible)
  }

  private maj(e: Entree, partiel: Partial<EtatVue>): void {
    const h = e.vue.webContents.isDestroyed() ? null : e.vue.webContents.navigationHistory
    e.etat = {
      ...e.etat,
      ...partiel,
      peutReculer: h?.canGoBack() ?? false,
      peutAvancer: h?.canGoForward() ?? false
    }
    this.appliquer(e)
    this.rappels.surEtat(e.etat)
  }

  private decider(e: Entree, url: string, nouvelleFenetre: boolean): DecisionLien {
    return deciderLien(url, { nonPdf: e.nonPdf, urlActuelle: e.vue.webContents.getURL(), enSso: e.sso, nouvelleFenetre })
  }

  /** Applique une décision qui remplace la navigation d'origine (celle-ci a été annulée ou refusée). */
  private appliquerDecision(e: Entree, d: DecisionLien, url: string): void {
    switch (d.type) {
      case 'pdf':
        this.rappels.surLienPdf(d.lien, e.id, d.cible)
        break
      case 'google':
        // Lien Google : il s'ouvre dans la même vue (le bouton Retour ramène à Classroom/Gmail).
        void e.vue.webContents.loadURL(d.cible).catch(() => undefined)
        break
      case 'dehors':
        void shell.openExternal(d.cible)
        break
      case 'sso':
      case 'bloquer':
        log.warn(`Google ${e.id} : lien bloqué (${url.slice(0, 80)})`)
        break
    }
  }

  /** Échec fermé : toute erreur imprévue dans un gestionnaire de navigation annule la navigation. */
  private refuserSurErreur(e: Entree, ev: { preventDefault(): void }, erreur: unknown): void {
    ev.preventDefault()
    log.warn(`Google ${e.id} : navigation refusée après une erreur (${String(erreur)})`)
  }

  private brancher(e: Entree): void {
    const wc = e.vue.webContents

    // Nouvelle fenêtre : toujours refusée ; le lien est traité à part (lecteur, même vue ou navigateur).
    wc.setWindowOpenHandler(({ url }) => {
      try {
        if (url && url !== 'about:blank') {
          const d = this.decider(e, url, true)
          this.appliquerDecision(e, d.type === 'sso' ? { type: 'bloquer' } : d, url)
        }
      } catch (erreur) {
        log.warn(`Google ${e.id} : fenêtre refusée après une erreur (${String(erreur)})`)
      }
      return { action: 'deny' }
    })
    wc.on('will-navigate', (ev) => {
      try {
        if (!ev.isMainFrame) return
        const d = this.decider(e, ev.url, false)
        if (d.type === 'google' && d.cible === ev.url) return // navigation Google normale
        if (d.type === 'sso') {
          e.sso = true // départ vers le portail de connexion de l'établissement
          return
        }
        ev.preventDefault()
        this.appliquerDecision(e, d, ev.url)
      } catch (erreur) {
        this.refuserSurErreur(e, ev, erreur)
      }
    })
    wc.on('will-redirect', (ev) => {
      try {
        if (!ev.isMainFrame) return
        const d = this.decider(e, ev.url, false)
        if (d.type === 'google') return // redirection entre domaines Google (redirecteur compris)
        if (d.type === 'sso') {
          e.sso = true
          return
        }
        ev.preventDefault()
        this.appliquerDecision(e, d, ev.url)
      } catch (erreur) {
        this.refuserSurErreur(e, ev, erreur)
      }
    })

    wc.on('did-start-loading', () => this.maj(e, { enCours: true }))
    wc.on('did-stop-loading', () => this.maj(e, { enCours: false, ...(e.etat.phase === 'chargement' ? { phase: 'prete' } : {}) }))
    wc.on('dom-ready', () => {
      if (e.etat.phase === 'chargement') this.maj(e, { phase: 'prete' })
    })
    wc.on('did-fail-load', (_ev, code, description, url, cadrePrincipal) => {
      // -3 = navigation annulée (redirection interceptée, nouvelle navigation) : pas une erreur.
      if (!cadrePrincipal || code === -3) return
      log.warn(`Google ${e.id} : échec de chargement ${code} ${description}`)
      this.maj(e, { phase: 'erreur', erreur: messageErreurReseau(code, description), url: url || e.etat.url })
    })
    const surNavigation = (url: string): void => {
      if (domaineAutorise(url)) e.sso = false
      if (estRefusConnexion(url)) {
        log.warn(`Google ${e.id} : connexion refusée par Google (navigateur jugé non sécurisé)`)
        this.maj(e, { phase: 'refus', url })
      } else {
        this.maj(e, { url, ...(e.etat.phase === 'refus' ? { phase: 'prete' as const } : {}) })
      }
    }
    wc.on('did-navigate', (_ev, url) => surNavigation(url))
    wc.on('did-navigate-in-page', (_ev, url, cadrePrincipal) => {
      if (cadrePrincipal) surNavigation(url)
    })
    wc.on('page-title-updated', (_ev, titre) => {
      this.maj(e, { titre })
      this.rappels.surTitre(e.id, titre)
    })
    wc.on('render-process-gone', (_ev, details) => {
      log.error(`Google ${e.id} : processus arrêté (${details.reason})`)
      if (details.reason !== 'clean-exit') this.maj(e, { phase: 'erreur', erreur: 'La page s’est arrêtée.' })
    })

    // Raccourcis de navigation (Alt+←/→, F5, Ctrl+R) : il n'y a pas de barre d'adresse.
    wc.on('before-input-event', (ev, input) => {
      if (input.type !== 'keyDown') return
      const h = wc.navigationHistory
      if (input.alt && !input.control && input.key === 'ArrowLeft') {
        if (h.canGoBack()) h.goBack()
        ev.preventDefault()
      } else if (input.alt && !input.control && input.key === 'ArrowRight') {
        if (h.canGoForward()) h.goForward()
        ev.preventDefault()
      } else if (input.key === 'F5' || (input.control && !input.alt && input.key.toLowerCase() === 'r')) {
        wc.reload()
        ev.preventDefault()
      }
    })

    // Menu contextuel minimal (Electron n'en fournit aucun).
    wc.on('context-menu', (_ev, p) => {
      const items: MenuItemConstructorOptions[] = []
      if (p.misspelledWord) {
        for (const s of p.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => wc.replaceMisspelling(s) })
        items.push({ label: 'Ajouter au dictionnaire', click: () => this.ses.addWordToSpellCheckerDictionary(p.misspelledWord) })
        items.push({ type: 'separator' })
      }
      const lienExterne = p.linkURL ? deballerRedirection(p.linkURL) : ''
      if (lienExterne && ouvrableDehors(lienExterne)) {
        items.push({ label: 'Ouvrir le lien dans le navigateur', click: () => void shell.openExternal(lienExterne) })
        items.push({ label: 'Copier l’adresse du lien', click: () => clipboard.writeText(lienExterne) })
        items.push({ type: 'separator' })
      }
      if (p.isEditable) {
        items.push({ label: 'Couper', role: 'cut', enabled: p.editFlags.canCut })
        items.push({ label: 'Copier', role: 'copy', enabled: p.editFlags.canCopy })
        items.push({ label: 'Coller', role: 'paste', enabled: p.editFlags.canPaste })
        items.push({ label: 'Tout sélectionner', role: 'selectAll' })
      } else if (p.selectionText.trim()) {
        items.push({ label: 'Copier', role: 'copy' })
      }
      while (items.length && items[items.length - 1].type === 'separator') items.pop()
      if (items.length) Menu.buildFromTemplate(items).popup({ window: this.fenetre })
    })
  }
}
