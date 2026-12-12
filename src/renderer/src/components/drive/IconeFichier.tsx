import type { ComponentType } from 'react'
import {
  ClipboardList,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  Link2,
  PenTool,
  Presentation,
  type LucideProps
} from 'lucide-react'
import type { TypeFichier } from '../../../../shared/drive'

/** Icône et teinte discrète par famille (classe CSS `drive-icone-<type>`). */
const ICONES: Record<TypeFichier, ComponentType<LucideProps>> = {
  dossier: Folder,
  pdf: FileText,
  document: FileText,
  tableur: FileSpreadsheet,
  presentation: Presentation,
  dessin: PenTool,
  formulaire: ClipboardList,
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  archive: FileArchive,
  texte: FileText,
  raccourci: Link2,
  autre: File
}

export const LIBELLES_TYPES: Record<TypeFichier, string> = {
  dossier: 'Dossier',
  pdf: 'PDF',
  document: 'Document',
  tableur: 'Feuille de calcul',
  presentation: 'Présentation',
  dessin: 'Dessin',
  formulaire: 'Formulaire',
  image: 'Image',
  video: 'Vidéo',
  audio: 'Audio',
  archive: 'Archive',
  texte: 'Texte',
  raccourci: 'Raccourci',
  autre: 'Fichier'
}

export function IconeFichier({ type, raccourci = false }: { type: TypeFichier; raccourci?: boolean }): React.JSX.Element {
  const Icone = ICONES[type]
  return (
    <span className={`drive-icone drive-icone-${type}`} aria-hidden>
      <Icone size={18} strokeWidth={1.7} />
      {raccourci && (
        <span className="drive-icone-raccourci">
          <Link2 size={9} strokeWidth={2.4} />
        </span>
      )}
    </span>
  )
}
