import { describe, expect, it } from 'vitest'
import { analyserErreurApi, analyserErreurOAuth, lireErreurOAuth, versErreurGoogle } from './erreurs'

describe('erreurs OAuth', () => {
  it('admin_policy_enforced → blocage par le lycée, message clair', () => {
    const e = analyserErreurOAuth({ error: 'admin_policy_enforced' }, 'consentement')
    expect(e.code).toBe('blocage_admin')
    expect(e.titre).toBe('Ton lycée bloque les applis extérieures pour ton compte')
  })

  it('org_internal (seul ou comme sous-type d’access_denied) → blocage par le lycée', () => {
    expect(analyserErreurOAuth({ error: 'org_internal' }, 'consentement').code).toBe('blocage_admin')
    expect(analyserErreurOAuth({ error: 'access_denied', error_subtype: 'org_internal' }, 'consentement').code).toBe('blocage_admin')
    expect(
      analyserErreurOAuth({ error: 'access_denied', error_description: 'Access blocked: your administrator has restricted this app' }, 'consentement')
        .code
    ).toBe('blocage_admin')
  })

  it('appli en mode test, compte non testeur → testeur manquant', () => {
    const e = analyserErreurOAuth(
      {
        error: 'access_denied',
        error_description:
          'Cartable has not completed the Google verification process. The app is currently being tested, and can only be accessed by developer-approved testers.'
      },
      'consentement'
    )
    expect(e.code).toBe('testeur_manquant')
    expect(e.detail).toContain('Utilisateurs test')
  })

  it('access_denied simple → refus de l’utilisateur', () => {
    expect(analyserErreurOAuth({ error: 'access_denied' }, 'consentement').code).toBe('refus')
  })

  it('invalid_grant dépend du contexte', () => {
    expect(analyserErreurOAuth({ error: 'invalid_grant' }, 'renouvellement').code).toBe('reconnexion')
    expect(analyserErreurOAuth({ error: 'invalid_grant' }, 'echange').code).toBe('echange')
  })

  it('mauvais type de client → client invalide ; portée → portee', () => {
    expect(analyserErreurOAuth({ error: 'redirect_uri_mismatch' }, 'consentement').code).toBe('client_invalide')
    expect(analyserErreurOAuth({ error: 'invalid_client' }, 'echange').code).toBe('client_invalide')
    expect(analyserErreurOAuth({ error: 'deleted_client' }, 'renouvellement').code).toBe('client_invalide')
    expect(analyserErreurOAuth({ error: 'invalid_scope' }, 'consentement').code).toBe('portee')
  })

  it('lit un corps d’erreur du point de jeton sans lever', () => {
    expect(lireErreurOAuth({ error: 'invalid_grant', error_description: 'expiré' })).toEqual({
      error: 'invalid_grant',
      error_description: 'expiré',
      error_subtype: undefined
    })
    expect(lireErreurOAuth(null)).toBeNull()
    expect(lireErreurOAuth({ autre: 1 })).toBeNull()
  })
})

describe('erreurs des API', () => {
  it('API non activée dans le projet → nom de l’API à activer', () => {
    const e = analyserErreurApi(403, {
      error: {
        code: 403,
        message: 'Google Classroom API has not been used in project 123 before or it is disabled.',
        status: 'PERMISSION_DENIED',
        details: [{ reason: 'SERVICE_DISABLED', metadata: { service: 'classroom.googleapis.com' } }]
      }
    })
    expect(e.code).toBe('api_desactivee')
    expect(e.detail).toContain('Google Classroom API')
  })

  it('Classroom coupé par l’administrateur → api_bloquee_admin', () => {
    const e = analyserErreurApi(403, { error: { code: 403, message: '@ClassroomApiDisabled The user is not permitted to access the Classroom API.', status: 'PERMISSION_DENIED' } })
    expect(e.code).toBe('api_bloquee_admin')
  })

  it('portée insuffisante, quota, 401 et autres', () => {
    expect(analyserErreurApi(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } }).code).toBe('portee')
    expect(analyserErreurApi(429, {}).code).toBe('quota')
    expect(analyserErreurApi(401, {}).code).toBe('reconnexion')
    expect(analyserErreurApi(403, { error: { message: 'Nope' } }).code).toBe('permission')
    const e = analyserErreurApi(500, null)
    expect(e.code).toBe('http')
    expect(e.statut).toBe(500)
  })

  it('versErreurGoogle : TypeError réseau → reseau ; délai → reseau ; autre → inconnue', () => {
    expect(versErreurGoogle(new TypeError('fetch failed')).code).toBe('reseau')
    const delai = new Error('délai')
    delai.name = 'TimeoutError'
    expect(versErreurGoogle(delai).code).toBe('reseau')
    expect(versErreurGoogle('bizarre').code).toBe('inconnue')
  })
})
