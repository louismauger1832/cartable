import { describe, expect, it } from 'vitest'
import { lireTitreGmail } from './titre'

describe('lireTitreGmail', () => {
  it('français', () => {
    expect(lireTitreGmail('Boîte de réception (3) - louis.martin@exemple.fr - Gmail')).toEqual({
      nonLus: 3,
      compte: 'louis.martin@exemple.fr'
    })
    expect(lireTitreGmail('Boîte de réception - louis@exemple.fr - Gmail')).toEqual({ nonLus: 0, compte: 'louis@exemple.fr' })
    expect(lireTitreGmail('Boîte de réception (1 234) - louis@exemple.fr - Gmail').nonLus).toBe(1234)
  })
  it('anglais', () => {
    expect(lireTitreGmail('Inbox (12) - eleve@exemple.fr - Gmail')).toEqual({ nonLus: 12, compte: 'eleve@exemple.fr' })
    expect(lireTitreGmail('Inbox (1,234) - eleve@exemple.fr - Gmail').nonLus).toBe(1234)
    expect(lireTitreGmail('Inbox - eleve@exemple.fr - Gmail').nonLus).toBe(0)
  })
  it('autres vues : nombre inconnu, compte lu quand même', () => {
    expect(lireTitreGmail('Re: Devoir de maths - louis@exemple.fr - Gmail')).toEqual({ nonLus: null, compte: 'louis@exemple.fr' })
    expect(lireTitreGmail('Messages envoyés - louis@exemple.fr - Gmail').nonLus).toBeNull()
  })
  it('titres vides ou de chargement', () => {
    expect(lireTitreGmail('Gmail')).toEqual({ nonLus: null, compte: null })
    expect(lireTitreGmail('')).toEqual({ nonLus: null, compte: null })
    expect(lireTitreGmail(undefined)).toEqual({ nonLus: null, compte: null })
  })
})
