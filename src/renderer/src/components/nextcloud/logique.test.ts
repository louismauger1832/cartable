import { describe, expect, it } from 'vitest'
import { BILAN_VIDE, type Bilan, type EtatEnvoi } from '../../../../shared/nextcloud'
import { DEFINITIF, sortAncien, actionMiseAJour, etiquette, fraction, phraseATelecharger, phraseEnvoi, trier } from './logique'

const envoi = (p: Partial<EtatEnvoi>): EtatEnvoi => ({
  id: 'e', destination: 'Cours', phase: 'envoi', fichiers: { faits: 0, total: 0, ignores: 0, remplaces: 0 }, octets: { faits: 0, total: 0 }, enCours: null,
  question: null, erreur: null, echecs: [], nbEchecs: 0, liensIgnores: 0, nettoyageImpossible: false, finalisation: false, incertains: 0, remarques: [], ...p
})

describe('ce que devient l’ancien fichier, dit avant l’action', () => {
  it('sans corbeille ni versions : définitif, avec le texte imposé', () => {
    for (const voie of ['corbeille', 'ecrase'] as const) expect(sortAncien({ corbeille: false, versions: false }, voie)).toEqual({ definitif: true, texte: DEFINITIF })
  })
  it('chaque voie dépend de son filet', () => {
    expect(sortAncien({ corbeille: true, versions: true }, 'corbeille')).toEqual({ definitif: false, texte: 'Récupérable depuis la corbeille du Nextcloud (au moins 30 jours).' })
    expect(sortAncien({ corbeille: true, versions: true }, 'ecrase').definitif).toBe(false)
    expect(sortAncien({ corbeille: true, versions: false }, 'corbeille').definitif).toBe(false)
    expect(sortAncien({ corbeille: false, versions: true }, 'corbeille').definitif).toBe(true)
    expect(sortAncien({ corbeille: true, versions: false }, 'ecrase').definitif).toBe(true)
    expect(sortAncien({ corbeille: false, versions: true }, 'ecrase').definitif).toBe(false)
  })
})

describe('Cloud, phrases et tri', () => {
  it('dossiers d’abord, numéros dans l’ordre, entrée non modifiée', () => {
    const entree = [{ nom: 'TP 10', dossier: false }, { nom: 'TP 2', dossier: false }, { nom: 'zoo', dossier: true }, { nom: 'École', dossier: true }]
    expect(trier(entree).map((e) => e.nom)).toEqual(['École', 'zoo', 'TP 2', 'TP 10'])
    expect(entree[0].nom).toBe('TP 10')
  })

  it('bilan en français, singulier et pluriel', () => {
    expect(phraseATelecharger(BILAN_VIDE)).toBe('')
    expect(phraseATelecharger({ ...BILAN_VIDE, supprimes: 3 })).toBe('')
    expect(phraseATelecharger({ ...BILAN_VIDE, nouvellesVersions: 2, nouveaux: 1 })).toBe('2 nouvelles versions, 1 nouvel élément')
  })

  it('un élément supprimé du Nextcloud ne propose jamais de mise à jour', () => {
    const supprime = { dossier: true, etat: 'supprime' as const, bilan: { ...BILAN_VIDE, supprimes: 1 }, enCours: false, homonyme: false }
    expect(etiquette(supprime).texte).toBe('Supprimé du Nextcloud')
    expect(actionMiseAJour(supprime)).toBeNull()
    expect(etiquette({ dossier: true, etat: 'a-jour', bilan: { ...BILAN_VIDE, supprimes: 2 }, enCours: false, homonyme: false }).texte).toBe('2 éléments supprimés du Nextcloud')
    expect(etiquette({ dossier: false, etat: 'absent', bilan: BILAN_VIDE, enCours: true, homonyme: false }).texte).toBe('Mise à jour en cours…')
    expect(etiquette({ ...supprime, homonyme: true }).texte).toBe('Ancien : supprimé du Nextcloud')
  })

  it('libellé de la mise à jour selon ce qui attend', () => {
    const a = (b: Partial<Bilan>): string | null => actionMiseAJour({ etat: 'a-jour', bilan: { ...BILAN_VIDE, ...b } })
    expect([a({}), a({ illisibles: 2 }), a({ absents: 1 }), a({ nouveaux: 1, illisibles: 1 })]).toEqual([null, 'Télécharger à nouveau', 'Télécharger', 'Mettre à jour'])
  })

  it('avancement borné, fichiers vides compris', () => {
    expect([fraction(0, 0, 0, 0), fraction(1, 2, 0, 0), fraction(0, 1, 50, 100), fraction(1, 1, 200, 100)]).toEqual([0, 0.5, 0.5, 1])
  })

  it('envois', () => {
    expect(phraseEnvoi(envoi({ phase: 'termine', fichiers: { faits: 2, total: 3, ignores: 1, remplaces: 0 }, liensIgnores: 2 }))).toBe('2 fichiers envoyés (1 ignoré, 2 liens non suivis)')
    expect(phraseEnvoi(envoi({ phase: 'echec', nbEchecs: 1, fichiers: { faits: 1, total: 2, ignores: 0, remplaces: 0 } }))).toBe('1 élément non envoyé, 1 fichier envoyé')
    expect(phraseEnvoi(envoi({ phase: 'echec' }))).toBe('Rien n’a été envoyé')
    expect(phraseEnvoi(envoi({ phase: 'termine' }))).toBe('Envoyé')
    expect(phraseEnvoi(envoi({ finalisation: true }))).toContain('Finalisation')
  })

  it('annulation : jamais « aucun envoyé » quand on ne le sait pas', () => {
    const annule = (p: Partial<EtatEnvoi>): string => phraseEnvoi(envoi({ phase: 'annule', ...p }))
    expect(annule({})).toBe('Annulé, aucun fichier envoyé')
    expect(annule({ incertains: 1 })).toContain('vérifie')
    expect(annule({ fichiers: { faits: 1, total: 2, ignores: 0, remplaces: 1 } })).toBe('Annulé, 1 fichier était déjà arrivé (1 a remplacé l’ancien)')
  })
})
