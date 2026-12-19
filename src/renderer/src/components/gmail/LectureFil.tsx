import { useEffect, useRef, useState, type RefObject } from 'react'
import { ChevronDown, Download, ExternalLink, FileText, ImageOff, LoaderCircle, Mail, MailOpen, Paperclip, RotateCw, WifiOff } from 'lucide-react'
import type { MessageLu, PieceJointe, ResultatLecture } from '../../../../shared/gmail'
import { codeGoogle } from '../../../../shared/codes'
import { CodeErreur } from '../CodeErreur'
import { CorpsMail } from './CorpsMail'
import { formaterDateComplete, formaterDateListe, formaterTaille, initiale, listePersonnes, teinteDe } from './format'

function PieceJointeVue({ messageId, piece }: { messageId: string; piece: PieceJointe }): React.JSX.Element {
  const [occupe, setOccupe] = useState<'ouvrir' | 'enregistrer' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const g = window.cartable.gmail

  const agir = async (action: 'ouvrir' | 'enregistrer'): Promise<void> => {
    setOccupe(action)
    setMessage(null)
    const r = action === 'ouvrir' ? await g.ouvrirPieceJointe(messageId, piece.partId) : await g.enregistrerPieceJointe(messageId, piece.partId)
    setOccupe(null)
    if (r && !r.ok && r.message) setMessage(r.message)
  }

  const Icone = piece.pdf ? FileText : Paperclip
  return (
    <div className="gm-pj">
      <button
        type="button"
        className={`gm-pj-principal${piece.pdf ? ' pdf' : ''}`}
        onClick={() => void agir(piece.pdf ? 'ouvrir' : 'enregistrer')}
        disabled={occupe !== null}
        title={piece.pdf ? 'Ouvrir dans le lecteur PDF' : 'Enregistrer sur ce PC'}
      >
        {occupe === 'ouvrir' ? <LoaderCircle size={16} className="gm-tourne" /> : <Icone size={16} />}
        <span className="gm-pj-nom">{piece.nom}</span>
        <span className="gm-pj-taille">{formaterTaille(piece.taille)}</span>
      </button>
      <button type="button" className="gm-pj-bouton" onClick={() => void agir('enregistrer')} disabled={occupe !== null} title="Enregistrer sur ce PC" aria-label={`Enregistrer ${piece.nom}`}>
        {occupe === 'enregistrer' ? <LoaderCircle size={15} className="gm-tourne" /> : <Download size={15} />}
      </button>
      {message && (
        <span className="gm-pj-erreur">
          {message}
          <CodeErreur code="CAR-505" className="gm-code" />
        </span>
      )}
    </div>
  )
}

function MessageVue({
  filId,
  message,
  ouvertAuDepart,
  survol
}: {
  filId: string
  message: MessageLu
  ouvertAuDepart: boolean
  survol: RefObject<HTMLDivElement | null>
}): React.JSX.Element {
  const [ouvert, setOuvert] = useState(ouvertAuDepart)
  const [htmlImages, setHtmlImages] = useState<string | null>(null)
  const [chargement, setChargement] = useState(false)
  const [echecImages, setEchecImages] = useState(false)

  const afficherImages = async (): Promise<void> => {
    setChargement(true)
    setEchecImages(false)
    const html = await window.cartable.gmail.afficherImages(filId, message.id)
    setChargement(false)
    if (html === null) setEchecImages(true)
    else setHtmlImages(html)
  }

  const de = message.de
  return (
    <article className={`gm-message${ouvert ? ' ouvert' : ''}`}>
      <button type="button" className="gm-message-entete" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}>
        <span className="pastille gm-avatar" aria-hidden style={{ ['--teinte' as string]: teinteDe(de.nom) }}>
          {initiale(de.nom)}
        </span>
        <span className="gm-message-qui">
          <span className="gm-message-nom">
            {de.nom}
            {ouvert && de.adresse && de.adresse !== de.nom && <span className="gm-message-adresse">&lt;{de.adresse}&gt;</span>}
          </span>
          <span className="gm-message-detail">
            {ouvert ? (message.a.length || message.cc.length ? `à ${listePersonnes([...message.a, ...message.cc])}` : '') : message.extrait}
          </span>
        </span>
        <span className="gm-message-date" title={formaterDateComplete(message.date)}>
          {message.piecesJointes.length > 0 && <Paperclip size={13} aria-label="Pièce jointe" />}
          {ouvert ? formaterDateComplete(message.date) : formaterDateListe(message.date)}
        </span>
      </button>
      {ouvert && (
        <div className="gm-message-contenu">
          {message.imagesBloquees > 0 && htmlImages === null && (
            <div className="gm-images">
              <ImageOff size={15} />
              <span>
                {message.imagesBloquees > 1 ? `${message.imagesBloquees} images masquées` : 'Une image masquée'} pour protéger ta vie privée.
                {echecImages && ' Rouvre le mail puis réessaie.'}
              </span>
              <button type="button" className="gm-lien-bouton" onClick={() => void afficherImages()} disabled={chargement}>
                {chargement ? 'Chargement…' : 'Afficher les images'}
              </button>
            </div>
          )}
          {message.html ? (
            <CorpsMail html={htmlImages ?? message.html} fond={message.fond} survol={survol} />
          ) : (
            <p className="gm-vide-corps">Ce mail n’a pas de texte.</p>
          )}
          {message.piecesJointes.length > 0 && (
            <div className="gm-pjs">
              {message.piecesJointes.map((p) => (
                <PieceJointeVue key={p.partId} messageId={message.id} piece={p} />
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  )
}

/** Lecture d'un fil : messages (les non lus et le dernier dépliés), pièces jointes, actions. Le fil est marqué lu. */
export function LectureFil({ filId }: { filId: string }): React.JSX.Element {
  const [resultat, setResultat] = useState<ResultatLecture | null>(null)
  const [essai, setEssai] = useState(0)
  const [nonLu, setNonLu] = useState(false)
  const survol = useRef<HTMLDivElement>(null)
  const defilement = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let actif = true
    setResultat(null)
    setNonLu(false)
    defilement.current?.scrollTo({ top: 0 })
    void window.cartable.gmail.lireFil(filId).then((r) => {
      if (actif) setResultat(r ?? { ok: false, erreur: { code: 'inconnue', titre: 'Lecture impossible' } })
    })
    return () => {
      actif = false
    }
  }, [filId, essai])

  const basculerLu = async (): Promise<void> => {
    if (await window.cartable.gmail.marquer(filId, nonLu)) setNonLu(!nonLu)
  }

  let contenu: React.JSX.Element
  if (!resultat) {
    contenu = (
      <div className="gm-squelette" aria-busy>
        <div className="gm-squelette-ligne large" />
        <div className="gm-squelette-ligne" />
        <div className="gm-squelette-bloc" />
      </div>
    )
  } else if (!resultat.ok) {
    contenu = (
      <div className="gm-etat-vide">
        <WifiOff size={26} strokeWidth={1.6} />
        <p className="gm-etat-titre">
          {resultat.erreur.titre}
          <CodeErreur code={codeGoogle(resultat.erreur.code)} className="gm-code" />
        </p>
        {resultat.erreur.detail && <p className="gm-etat-detail">{resultat.erreur.detail}</p>}
        <button type="button" className="bouton" onClick={() => setEssai((n) => n + 1)}>
          <RotateCw size={15} /> Réessayer
        </button>
      </div>
    )
  } else {
    const { fil, horsLigne } = resultat
    const dernier = fil.messages.length - 1
    contenu = (
      <>
        <header className="gm-lecture-entete">
          <h2 className="gm-lecture-objet">{fil.objet}</h2>
          <div className="gm-lecture-actions">
            <button type="button" className="gm-icone-bouton" onClick={() => void basculerLu()} title={nonLu ? 'Marquer comme lu' : 'Marquer comme non lu'}>
              {nonLu ? <MailOpen size={16} /> : <Mail size={16} />}
            </button>
            <button type="button" className="gm-icone-bouton" onClick={() => window.cartable.gmail.ouvrirDansGmail(fil.id)} title="Ouvrir dans Gmail (navigateur)">
              <ExternalLink size={16} />
            </button>
          </div>
        </header>
        {horsLigne && <p className="gm-bandeau discret">Hors ligne : version gardée sur ce PC.</p>}
        {fil.messages.length > 1 && (
          <p className="gm-lecture-compte">
            <ChevronDown size={13} /> {fil.messages.length} messages
          </p>
        )}
        <div className="gm-messages">
          {fil.messages.map((m, i) => (
            <MessageVue key={m.id} filId={fil.id} message={m} ouvertAuDepart={i === dernier || m.nonLu} survol={survol} />
          ))}
        </div>
      </>
    )
  }

  return (
    <div className="gm-lecture">
      <div className="gm-defilement gm-lecture-defilement" ref={defilement}>
        {contenu}
      </div>
      <div className="gm-lien-survol" ref={survol} aria-hidden />
    </div>
  )
}
