/**
 * Réponses JSON d'exemple de l'API Full Results v2 (écrites à la main d'après la documentation de Wolfram, pour les
 * tests seulement : aucune requête réelle n'est faite). Les adresses d'images sont fictives.
 */

export const REPONSE_DERIVEE = JSON.stringify({
  queryresult: {
    success: true,
    error: false,
    numpods: 3,
    datatypes: '',
    timedout: '',
    version: '2.6',
    pods: [
      {
        title: 'Input interpretation',
        scanner: 'Identity',
        id: 'Input',
        position: 100,
        error: false,
        numsubpods: 1,
        subpods: [
          {
            title: '',
            img: { src: 'https://www6b3.wolframalpha.com/Calculate/MSP/MSP1?MSPStoreType=image/gif&s=1', alt: 'd/dx(x^2 ln(x))', width: 120, height: 36, type: 'Default' },
            plaintext: 'd/dx(x^2 log(x))'
          }
        ]
      },
      {
        title: 'Derivative',
        scanner: 'Derivative',
        id: 'Result',
        position: 200,
        error: false,
        primary: true,
        numsubpods: 1,
        subpods: [
          {
            title: '',
            img: { src: 'https://www6b3.wolframalpha.com/Calculate/MSP/MSP2?MSPStoreType=image/gif&s=1', alt: 'x + 2 x log(x)', width: 140, height: 18 },
            plaintext: 'd/dx(x^2 log(x)) = x + 2 x log(x)'
          }
        ]
      },
      {
        title: 'Plots',
        id: 'Plot',
        error: false,
        numsubpods: 2,
        subpods: [
          { title: 'Plot 1', img: { src: 'https://www6b3.wolframalpha.com/Calculate/MSP/MSP3?MSPStoreType=image/gif&s=1' }, plaintext: '' },
          { title: 'Plot 2', img: { src: 'https://exemple-piege.test/image.gif' }, plaintext: '' }
        ]
      }
    ]
  }
})

export const REPONSE_DEUX_PLUS_DEUX = JSON.stringify({
  queryresult: {
    success: true,
    error: false,
    numpods: 2,
    pods: [
      { title: 'Input', id: 'Input', subpods: [{ title: '', plaintext: '2 + 2' }] },
      { title: 'Result', id: 'Result', primary: true, subpods: [{ title: '', plaintext: '4' }] }
    ]
  }
})

export const REPONSE_CLE_INVALIDE = JSON.stringify({
  queryresult: {
    success: false,
    error: { code: '1', msg: 'Invalid appid' },
    numpods: 0,
    datatypes: '',
    timedout: '',
    version: '2.6'
  }
})

export const REPONSE_RIEN = JSON.stringify({
  queryresult: {
    success: false,
    error: false,
    numpods: 0,
    didyoumeans: { score: '0.4', level: 'medium', val: 'derivative of x^2' },
    version: '2.6'
  }
})

export const REPONSE_RIEN_SANS_PROPOSITION = JSON.stringify({
  queryresult: { success: false, error: false, numpods: 0, version: '2.6' }
})
