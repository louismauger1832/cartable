/** Famille d'un fichier du Nextcloud (icône, lecteur PDF) : d'après son type annoncé, sinon son extension. */
import type { TypeFichier } from '../../shared/drive'
import { typeDeMime } from '../drive/liste'

const PAR_EXTENSION: Record<string, TypeFichier> = {
  pdf: 'pdf',
  doc: 'document', docx: 'document', odt: 'document', rtf: 'document',
  xls: 'tableur', xlsx: 'tableur', ods: 'tableur', csv: 'tableur',
  ppt: 'presentation', pptx: 'presentation', odp: 'presentation',
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', svg: 'image', heic: 'image',
  mp4: 'video', mkv: 'video', mov: 'video', avi: 'video', webm: 'video',
  mp3: 'audio', wav: 'audio', flac: 'audio', ogg: 'audio', m4a: 'audio',
  zip: 'archive', '7z': 'archive', rar: 'archive', gz: 'archive', tar: 'archive',
  txt: 'texte', md: 'texte'
}

export function typeFichier(i: { nom: string; dossier: boolean; mime: string }): TypeFichier {
  if (i.dossier) return 'dossier'
  const parMime = typeDeMime(i.mime)
  if (parMime !== 'autre') return parMime
  const extension = /\.([^.]+)$/.exec(i.nom)?.[1].toLowerCase() ?? ''
  return Object.hasOwn(PAR_EXTENSION, extension) ? PAR_EXTENSION[extension] : 'autre'
}
