import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowLeftRight, CircleAlert, Info, Network, Split } from 'lucide-react'
import { EclatCarte } from '../../components/EclatCarte'
import { BoutonCopier, Copiable, Segmente } from './communs'
import {
  analyser,
  bitsAdresse,
  convertir,
  decouperParHotes,
  decouperParNombre,
  lireBesoins,
  lireSaisie,
  octets,
  texteAdresse,
  vlsm,
  type Analyse,
  type Decoupage,
  type FormatNombre,
  type PlanVlsm,
  type SousReseau
} from './logique/ip'

const fr = (n: number): string => n.toLocaleString('fr-FR')

function Entete({ icone: Icone, titre, sousTitre }: { icone: typeof Network; titre: string; sousTitre?: string }): React.JSX.Element {
  return (
    <div className="ip-entete">
      <span className="ip-entete-icone">
        <Icone size={16} strokeWidth={1.8} />
      </span>
      <div>
        <h2 className="ip-entete-titre">{titre}</h2>
        {sousTitre && <p className="ip-entete-sous-titre">{sousTitre}</p>}
      </div>
    </div>
  )
}

function Message({ genre, children }: { genre: 'erreur' | 'info'; children: React.ReactNode }): React.JSX.Element {
  const Icone = genre === 'erreur' ? CircleAlert : Info
  return (
    <p className={`ip-message ${genre}`} role={genre === 'erreur' ? 'alert' : undefined}>
      <Icone size={14} strokeWidth={1.9} />
      <span>{children}</span>
    </p>
  )
}

/** Une ligne de résultat : libellé, valeur (mono), bouton copier. */
function Ligne({ libelle, valeur, note }: { libelle: string; valeur: string; note?: string }): React.JSX.Element {
  return (
    <div className="ip-ligne">
      <span className="ip-ligne-libelle">{libelle}</span>
      <span className="ip-ligne-valeur">
        {valeur}
        {note && <span className="ip-ligne-note">{note}</span>}
      </span>
      <BoutonCopier texte={valeur} titre={`Copier : ${libelle.toLowerCase()}`} />
    </div>
  )
}

// ---------- Binaire octet par octet ----------

function LigneBinaire({ libelle, adresse, prefixe }: { libelle: string; adresse: number; prefixe: number }): React.JSX.Element {
  const groupes = bitsAdresse(adresse)
  const decimaux = octets(adresse)
  return (
    <div className="ip-binaire-ligne">
      <span className="ip-binaire-libelle">{libelle}</span>
      <div className="ip-binaire-octets">
        {groupes.map((g, o) => (
          <div className="ip-octet" key={o}>
            <span className="ip-octet-dec">{decimaux[o]}</span>
            <span className="ip-octet-bits">
              {g.split('').map((b, i) => (
                <span key={i} className={o * 8 + i < prefixe ? 'bit-reseau' : 'bit-hote'}>
                  {b}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <BoutonCopier texte={groupes.join('.')} titre={`Copier ${libelle.toLowerCase()} en binaire`} />
    </div>
  )
}

function CarteBinaire({ a }: { a: Analyse }): React.JSX.Element {
  return (
    <section className="carte ip-carte ip-binaire">
      <EclatCarte />
      <Entete icone={Network} titre="En binaire, octet par octet" sousTitre={`/${a.prefixe} : ${a.prefixe} bits de réseau, ${32 - a.prefixe} bits d’hôte`} />
      <LigneBinaire libelle="Adresse" adresse={a.ip} prefixe={a.prefixe} />
      <LigneBinaire libelle="Masque" adresse={a.masque} prefixe={a.prefixe} />
      <LigneBinaire libelle="Réseau" adresse={a.reseau} prefixe={a.prefixe} />
      <div className="ip-legende">
        <span className="ip-legende-item reseau">Bits de réseau</span>
        <span className="ip-legende-item hote">Bits d’hôte</span>
      </div>
    </section>
  )
}

function CarteResultats({ a }: { a: Analyse }): React.JSX.Element {
  const masque = texteAdresse(a.masque)
  const role = a.role === 'réseau' ? 'c’est l’adresse du réseau' : a.role === 'broadcast' ? 'c’est l’adresse de diffusion' : undefined
  return (
    <section className="carte ip-carte ip-resultats">
      <EclatCarte />
      <Entete icone={Network} titre="Réseau" sousTitre={a.detail} />
      <div className="ip-lignes">
        <Ligne libelle="Adresse" valeur={texteAdresse(a.ip)} note={role} />
        <Ligne libelle="Masque" valeur={masque} />
        <Ligne libelle="CIDR" valeur={`/${a.prefixe}`} />
        <Ligne libelle="Masque inverse" valeur={texteAdresse(a.inverse)} />
        <Ligne libelle="Adresse réseau" valeur={`${texteAdresse(a.reseau)}`} />
        <Ligne
          libelle="Broadcast"
          valeur={a.broadcast === null ? 'aucun' : texteAdresse(a.broadcast)}
          note={a.prefixe === 31 ? 'lien point à point (RFC 3021)' : a.prefixe === 32 ? 'hôte seul' : undefined}
        />
        <Ligne libelle="Première utilisable" valeur={texteAdresse(a.premiere)} />
        <Ligne libelle="Dernière utilisable" valeur={texteAdresse(a.derniere)} />
        <Ligne libelle="Hôtes utilisables" valeur={fr(a.hotes)} note={a.prefixe < 31 ? `${fr(a.nbAdresses)} adresses − 2` : undefined} />
        <Ligne libelle="Classe" valeur={a.classe} />
        <Ligne libelle="Type" valeur={a.categorie} />
      </div>
    </section>
  )
}

// ---------- Découpage ----------

type ModeDecoupe = 'nombre' | 'hotes' | 'vlsm'

function plage(s: SousReseau): string {
  return s.premiere === s.derniere ? texteAdresse(s.premiere) : `${texteAdresse(s.premiere)} – ${texteAdresse(s.derniere)}`
}

function texteTableau(lignes: string[][]): string {
  return lignes.map((l) => l.join('\t')).join('\n')
}

function TableDecoupage({ d }: { d: Decoupage }): React.JSX.Element {
  const lignes = d.liste.map((s) => [`${texteAdresse(s.reseau)}/${s.prefixe}`, texteAdresse(s.masque), plage(s), s.broadcast === null ? '—' : texteAdresse(s.broadcast)])
  return (
    <>
      <div className="ip-resume">
        <span>
          <strong>{fr(d.total)}</strong> sous-réseau{d.total > 1 ? 'x' : ''} en <strong>/{d.prefixe}</strong> ({texteAdresse(d.masque)})
        </span>
        <span>
          <strong>{fr(d.hotesParSousReseau)}</strong> hôtes chacun
        </span>
        <span className="prog-barre-espace" />
        <BoutonCopier texte={texteTableau([['Réseau', 'Masque', 'Plage utilisable', 'Broadcast'], ...lignes])} titre="Copier le tableau" />
      </div>
      <div className="ip-table-zone">
        <table className="ip-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Réseau</th>
              <th>Masque</th>
              <th>Plage utilisable</th>
              <th>Broadcast</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={i}>
                <td className="ip-table-rang">{i + 1}</td>
                {l.map((c, j) => (
                  <td key={j}>{c === '—' ? c : <Copiable texte={c} />}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d.tronque && <Message genre="info">Seuls les {fr(d.liste.length)} premiers sous-réseaux sont listés.</Message>}
    </>
  )
}

function TableVlsm({ plan }: { plan: PlanVlsm }): React.JSX.Element {
  const lignes = plan.allocations.map((a) => [
    a.nom,
    String(a.besoin),
    `${texteAdresse(a.reseau)}/${a.prefixe}`,
    texteAdresse(a.masque),
    plage(a),
    a.broadcast === null ? '—' : texteAdresse(a.broadcast),
    String(a.hotes)
  ])
  return (
    <>
      <div className="ip-resume">
        <span>
          <strong>{fr(plan.utilisees)}</strong> adresses attribuées sur {fr(plan.total)}
        </span>
        <span>
          {plan.premiereLibre === null ? (
            'réseau rempli'
          ) : (
            <>
              <strong>{fr(plan.libres)}</strong> libres à partir de {texteAdresse(plan.premiereLibre)}
            </>
          )}
        </span>
        <span className="prog-barre-espace" />
        <BoutonCopier texte={texteTableau([['Nom', 'Besoin', 'Réseau', 'Masque', 'Plage utilisable', 'Broadcast', 'Hôtes'], ...lignes])} titre="Copier le plan" />
      </div>
      <div className="ip-table-zone">
        <table className="ip-table">
          <thead>
            <tr>
              <th>Besoin</th>
              <th>Réseau</th>
              <th>Masque</th>
              <th>Plage utilisable</th>
              <th>Broadcast</th>
              <th>Hôtes</th>
            </tr>
          </thead>
          <tbody>
            {plan.allocations.map((a, i) => (
              <tr key={i}>
                <td>
                  <span className="ip-table-nom">{a.nom}</span>
                  <span className="ip-table-besoin">{fr(a.besoin)} hôtes</span>
                </td>
                <td>
                  <Copiable texte={lignes[i][2]} />
                </td>
                <td>
                  <Copiable texte={lignes[i][3]} />
                </td>
                <td>
                  <Copiable texte={lignes[i][4]} />
                </td>
                <td>{a.broadcast === null ? '—' : <Copiable texte={lignes[i][5]} />}</td>
                <td className="ip-table-hotes">
                  {fr(a.hotes)}
                  {a.perdus > 0 && <span className="ip-table-perdus"> ({fr(a.perdus)} en trop)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** Toujours montée (même si l'adresse est en cours de frappe) pour garder les besoins saisis. */
function CarteDecoupage({ reseau }: { reseau: { ip: number; prefixe: number } | null }): React.JSX.Element {
  const ip = reseau?.ip ?? 0
  const prefixe = reseau?.prefixe ?? 0
  const [mode, setMode] = useState<ModeDecoupe>('vlsm')
  const [nombre, setNombre] = useState('4')
  const [hotes, setHotes] = useState('50')
  const [besoins, setBesoins] = useState('100, 50, 20, 2')

  const resultat = useMemo(() => {
    if (!reseau) return { ok: false as const, erreur: 'Corrige d’abord l’adresse ci-dessus.' }
    if (mode === 'vlsm') {
      const b = lireBesoins(besoins)
      return b.ok ? vlsm(ip, prefixe, b.valeur) : b
    }
    const texte = mode === 'nombre' ? nombre : hotes
    if (!/^\s*\d+\s*$/.test(texte)) return { ok: false as const, erreur: 'Saisis un nombre entier.' }
    return mode === 'nombre' ? decouperParNombre(ip, prefixe, Number(texte)) : decouperParHotes(ip, prefixe, Number(texte))
  }, [mode, nombre, hotes, besoins, ip, prefixe, reseau])

  return (
    <section className="carte ip-carte ip-decoupage">
      <EclatCarte />
      <div className="ip-decoupage-haut">
        <Entete icone={Split} titre="Découpage en sous-réseaux" sousTitre={reseau ? `À partir de ${texteAdresse(ip)}/${prefixe}` : undefined} />
        <Segmente
          groupe="decoupe"
          valeur={mode}
          surChoix={setMode}
          options={[
            { id: 'nombre', libelle: 'Nombre de sous-réseaux' },
            { id: 'hotes', libelle: 'Nombre d’hôtes' },
            { id: 'vlsm', libelle: 'VLSM' }
          ]}
        />
      </div>
      <label className="ip-champ">
        <span className="ip-champ-libelle">
          {mode === 'nombre' ? 'Combien de sous-réseaux ?' : mode === 'hotes' ? 'Combien d’hôtes par sous-réseau ?' : 'Besoins en hôtes (séparés par des virgules, nom facultatif : « Compta: 100 »)'}
        </span>
        <input
          className="ip-saisie"
          spellCheck={false}
          inputMode={mode === 'vlsm' ? 'text' : 'numeric'}
          value={mode === 'nombre' ? nombre : mode === 'hotes' ? hotes : besoins}
          onChange={(e) => (mode === 'nombre' ? setNombre : mode === 'hotes' ? setHotes : setBesoins)(e.target.value)}
        />
      </label>
      {!resultat.ok ? (
        <Message genre="erreur">{resultat.erreur}</Message>
      ) : 'allocations' in resultat.valeur ? (
        <TableVlsm plan={resultat.valeur} />
      ) : (
        <TableDecoupage d={resultat.valeur} />
      )}
    </section>
  )
}

// ---------- Conversion ----------

function CarteConversion(): React.JSX.Element {
  const [format, setFormat] = useState<FormatNombre>('dec')
  const [texte, setTexte] = useState('192.168.1.10')
  const r = useMemo(() => convertir(texte, format), [texte, format])
  const exemple = { dec: '200 ou 192.168.1.10', bin: '11001000 ou 11000000.10101000.1.1010', hex: 'C8 ou C0.A8.01.0A' }[format]
  return (
    <section className="carte ip-carte ip-conversion">
      <EclatCarte />
      <Entete icone={ArrowLeftRight} titre="Conversion" sousTitre="Un octet ou une adresse, d’une base à l’autre" />
      <Segmente
        groupe="format"
        valeur={format}
        surChoix={setFormat}
        options={[
          { id: 'dec', libelle: 'Décimal' },
          { id: 'bin', libelle: 'Binaire' },
          { id: 'hex', libelle: 'Hexa' }
        ]}
      />
      <input className="ip-saisie" spellCheck={false} value={texte} placeholder={exemple} onChange={(e) => setTexte(e.target.value)} aria-label="Valeur à convertir" />
      {r.ok ? (
        <div className="ip-lignes">
          <Ligne libelle="Décimal" valeur={r.valeur.dec} />
          <Ligne libelle="Binaire" valeur={r.valeur.bin} />
          <Ligne libelle="Hexadécimal" valeur={r.valeur.hex} />
          {r.valeur.genre === 'entier' && r.valeur.pointee && <Ligne libelle="Adresse" valeur={r.valeur.pointee} />}
          {r.valeur.genre === 'adresse' && r.valeur.entier && <Ligne libelle="Entier 32 bits" valeur={fr(Number(r.valeur.entier))} />}
        </div>
      ) : (
        <Message genre="erreur">{r.erreur}</Message>
      )}
    </section>
  )
}

// ---------- Vue ----------

export function IP(): React.JSX.Element {
  const [adresse, setAdresse] = useState('192.168.1.10/24')
  const [masque, setMasque] = useState('')
  const saisie = useMemo(() => lireSaisie(adresse, masque), [adresse, masque])
  const analyse = useMemo(() => (saisie.ok ? analyser(saisie.valeur.ip, saisie.valeur.prefixe) : null), [saisie])
  const reseau = useMemo(() => (analyse ? { ip: analyse.reseau, prefixe: analyse.prefixe } : null), [analyse])

  return (
    <motion.div className="ip" layoutScroll>
      <section className="carte ip-carte ip-saisie-carte">
        <EclatCarte />
        <div className="ip-saisie-champs">
          <label className="ip-champ ip-champ-adresse">
            <span className="ip-champ-libelle">Adresse IPv4 (avec /CIDR ou masque)</span>
            <input
              className={`ip-saisie grande${saisie.ok ? '' : ' invalide'}`}
              spellCheck={false}
              value={adresse}
              placeholder="192.168.1.10/24"
              onChange={(e) => setAdresse(e.target.value)}
            />
          </label>
          <label className="ip-champ ip-champ-masque">
            <span className="ip-champ-libelle">Masque (facultatif)</span>
            <input className="ip-saisie grande" spellCheck={false} value={masque} placeholder="255.255.255.0 ou /24" onChange={(e) => setMasque(e.target.value)} />
          </label>
        </div>
        {!saisie.ok ? (
          <Message genre="erreur">{saisie.erreur}</Message>
        ) : saisie.valeur.masqueDeduit ? (
          <Message genre="info">
            Pas de masque saisi : celui de la classe {analyse?.classe} est pris (/{saisie.valeur.prefixe}).
          </Message>
        ) : (
          <Message genre="info">
            {texteAdresse(saisie.valeur.ip)}/{saisie.valeur.prefixe} : adresse valide.
          </Message>
        )}
      </section>

      {/* Positions fixes : la conversion et le découpage gardent leur saisie pendant que l'adresse est invalide. */}
      {analyse && <CarteBinaire a={analyse} />}
      <div className={`ip-colonnes${analyse ? '' : ' seule'}`}>
        {analyse && <CarteResultats a={analyse} />}
        <CarteConversion />
      </div>
      <CarteDecoupage reseau={reseau} />
    </motion.div>
  )
}
