import { useCallback, useState } from 'react'
import { lireReplies } from './logique'

/**
 * Rubriques repliées (toutes sont dépliées au premier affichage), gardées d'un lancement à l'autre. Seulement des
 * empreintes d'identifiants : le stockage des pages n'est pas chiffré, aucun nom n'y va.
 */
const CLE_REPLIES = 'cartable.cours.rubriques-repliees'
/** Les plus anciennes partent d'abord. */
const MAX_REPLIES = 2000

function lire(): Set<string> {
  try {
    return lireReplies(localStorage.getItem(CLE_REPLIES))
  } catch {
    return new Set()
  }
}

/** Compte Google retiré : la mémoire des rubriques part avec ses données. */
export function oublierReplies(): void {
  try {
    localStorage.removeItem(CLE_REPLIES)
  } catch {
    // Stockage indisponible : rien n'y était gardé.
  }
}

export function useReplies(): { replies: ReadonlySet<string>; replier: (cles: readonly string[], replie: boolean) => void } {
  const [replies, setReplies] = useState<ReadonlySet<string>>(lire)
  const replier = useCallback((cles: readonly string[], replie: boolean): void => {
    setReplies((avant) => {
      const s = new Set(avant)
      for (const c of cles) {
        s.delete(c)
        if (replie) s.add(c)
      }
      const garde = new Set([...s].slice(-MAX_REPLIES))
      try {
        localStorage.setItem(CLE_REPLIES, JSON.stringify([...garde]))
      } catch {
        // Stockage indisponible : l'état ne vaut que pour cette session.
      }
      return garde
    })
  }, [])
  return { replies, replier }
}
