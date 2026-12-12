import { describe, expect, it } from 'vitest'
import type { FichierDrive } from '../../../../shared/drive'
import {
  actionFichier,
  dossierCourant,
  entrerDossier,
  filInitial,
  filtrerParNom,
  formaterDate,
  formaterTaille,
  ilYA,
  normaliser,
  remonterA,
  remonterDUn,
  trierFichiers,
  triParDefaut
} from './logique'

function f(partiel: Partial<FichierDrive> & { id: string }): FichierDrive {
  return {
    nom: partiel.id,
    mimeType: 'application/pdf',
    type: 'pdf',
    date: null,
    taille: null,
    proprietaire: null,
    lisible: true,
    dossierCible: null,
    ...partiel
  }
}

describe('fil d’Ariane', () => {
  it('entre, remonte, ne boucle pas', () => {
    let fil = filInitial('mon-drive')
    expect(fil).toEqual([{ id: null, nom: 'Mon Drive' }])
    expect(dossierCourant(fil)).toBeNull()
    fil = entrerDossier(fil, { id: 'a', nom: 'Maths' })
    fil = entrerDossier(fil, { id: 'b', nom: 'Chapitre 1' })
    expect(fil.map((e) => e.nom)).toEqual(['Mon Drive', 'Maths', 'Chapitre 1'])
    expect(dossierCourant(fil)).toBe('b')
    // Raccourci qui ramène vers un dossier déjà dans le fil : on y remonte.
    expect(entrerDossier(fil, { id: 'a', nom: 'Maths' }).map((e) => e.id)).toEqual([null, 'a'])
    expect(remonterA(fil, 0)).toEqual(filInitial('mon-drive'))
    expect(remonterA(fil, 1).map((e) => e.id)).toEqual([null, 'a'])
    expect(remonterA(fil, 7)).toBe(fil)
    expect(remonterA(fil, -1)).toBe(fil)
    expect(remonterDUn(fil).map((e) => e.id)).toEqual([null, 'a'])
    expect(remonterDUn(filInitial('recents'))).toEqual(filInitial('recents'))
    expect(filInitial('partages')[0].nom).toBe('Partagés avec moi')
  })
})

describe('actionFichier', () => {
  it('dossier, lecteur ou navigateur', () => {
    expect(actionFichier(f({ id: 'd', type: 'dossier', lisible: false }))).toBe('dossier')
    expect(actionFichier(f({ id: 'r', type: 'dossier', dossierCible: 'x', lisible: false }))).toBe('dossier')
    expect(actionFichier(f({ id: 'p' }))).toBe('lecteur')
    expect(actionFichier(f({ id: 'doc', type: 'document' }))).toBe('lecteur')
    expect(actionFichier(f({ id: 'img', type: 'image', lisible: false }))).toBe('navigateur')
  })
})

describe('trierFichiers', () => {
  const liste = [
    f({ id: 'b', nom: 'Chapitre 10', date: '2026-12-01T00:00:00Z', taille: 300 }),
    f({ id: 'dos', nom: 'Zèbre', type: 'dossier', lisible: false }),
    f({ id: 'a', nom: 'chapitre 2', date: '2026-12-05T00:00:00Z', taille: 100 }),
    f({ id: 'c', nom: 'Écologie', date: null, taille: null }),
    f({ id: 'dos2', nom: 'Anglais', type: 'dossier', lisible: false })
  ]
  it('par nom : dossiers d’abord, ordre naturel, sans tenir compte de la casse ni des accents', () => {
    expect(trierFichiers(liste, { cle: 'nom', sens: 'asc' }).map((x) => x.id)).toEqual(['dos2', 'dos', 'a', 'b', 'c'])
    expect(trierFichiers(liste, { cle: 'nom', sens: 'desc' }).map((x) => x.id)).toEqual(['dos', 'dos2', 'c', 'b', 'a'])
  })
  it('par date et par taille : valeurs absentes à la fin', () => {
    expect(trierFichiers(liste, { cle: 'date', sens: 'desc' }).map((x) => x.id)).toEqual(['dos2', 'dos', 'a', 'b', 'c'])
    expect(trierFichiers(liste, { cle: 'date', sens: 'asc' }).map((x) => x.id)).toEqual(['dos2', 'dos', 'b', 'a', 'c'])
    expect(trierFichiers(liste, { cle: 'taille', sens: 'asc' }).map((x) => x.id)).toEqual(['dos2', 'dos', 'a', 'b', 'c'])
  })
  it('ne modifie pas l’entrée', () => {
    const copie = [...liste]
    trierFichiers(liste, { cle: 'nom', sens: 'asc' })
    expect(liste).toEqual(copie)
  })
  it('tri par défaut selon l’espace', () => {
    expect(triParDefaut('recents')).toEqual({ cle: 'date', sens: 'desc' })
    expect(triParDefaut('mon-drive')).toEqual({ cle: 'nom', sens: 'asc' })
  })
})

describe('recherche par nom', () => {
  const liste = [f({ id: '1', nom: 'Évaluation de Physique' }), f({ id: '2', nom: 'TD physique-chimie' }), f({ id: '3', nom: 'Anglais' })]
  it('sans accents, sans casse, tous les mots', () => {
    expect(normaliser('  Évaluation   MATHS ')).toBe('evaluation maths')
    expect(filtrerParNom(liste, 'physique').map((x) => x.id)).toEqual(['1', '2'])
    expect(filtrerParNom(liste, 'evaluation PHYS').map((x) => x.id)).toEqual(['1'])
    expect(filtrerParNom(liste, 'chimie td').map((x) => x.id)).toEqual(['2'])
    expect(filtrerParNom(liste, 'histoire')).toEqual([])
    expect(filtrerParNom(liste, '   ')).toHaveLength(3)
  })
})

describe('affichage', () => {
  const maintenant = Date.parse('2026-12-11T15:00:00')
  it('ilYA', () => {
    expect(ilYA(new Date(maintenant - 20_000).toISOString(), maintenant)).toBe('à l’instant')
    expect(ilYA(new Date(maintenant - 5 * 60_000).toISOString(), maintenant)).toBe('il y a 5 min')
    expect(ilYA(new Date(maintenant - 3 * 3600_000).toISOString(), maintenant)).toBe('il y a 3 h')
    expect(ilYA(new Date(maintenant - 30 * 3600_000).toISOString(), maintenant)).toBe('hier')
    expect(ilYA(new Date(maintenant - 4 * 86400_000).toISOString(), maintenant)).toBe('il y a 4 j')
    expect(ilYA(null, maintenant)).toBe('jamais')
    expect(ilYA('n’importe quoi', maintenant)).toBe('jamais')
  })
  it('formaterDate', () => {
    expect(formaterDate(new Date(Date.parse('2026-12-11T09:05:00')).toISOString(), maintenant)).toMatch(/09:05/)
    expect(formaterDate('2026-03-04T12:00:00', maintenant)).toMatch(/^4 mars$/)
    expect(formaterDate('2025-03-04T12:00:00', maintenant)).toMatch(/2025/)
    expect(formaterDate(null, maintenant)).toBe('—')
  })
  it('formaterTaille', () => {
    expect(formaterTaille(null)).toBe('—')
    expect(formaterTaille(820)).toBe('820 o')
    expect(formaterTaille(12 * 1024)).toBe('12 Ko')
    expect(formaterTaille(3.4 * 1024 * 1024)).toBe('3,4 Mo')
    expect(formaterTaille(1.25 * 1024 ** 3)).toBe('1,3 Go')
    expect(formaterTaille(-1)).toBe('—')
  })
})
