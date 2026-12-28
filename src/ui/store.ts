// Work is kept in this browser only, so a page refresh does not lose it. There is no database.
import { useEffect, useState } from 'react'
import type { Customer } from '../match'
import type { Decisions, DraftDecision, Item } from '../workflow'

export interface Saved { items: Item[]; decisions: Decisions; messages: Record<string, DraftDecision>; customers?: Customer[] /* the visitor's own list */; guide?: boolean /* the guided example is open */ }
export const EMPTY: Saved = { items: [], decisions: {}, messages: {} }

export const KEY = 'invoice-readiness-v1' // change it when the shape changes

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return saved && Array.isArray(saved.items) && saved.decisions && saved.messages ? saved : EMPTY
  } catch {
    return EMPTY
  }
}

export function useSaved() {
  const [saved, setSaved] = useState(load)
  const [failed, setFailed] = useState(false) // the last change could not be saved
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved))
      setFailed(false)
    } catch { // storage is off or full: the page still works, but the visitor must know
      setFailed(true)
    }
  }, [saved])
  // Follow changes made in another tab, so an old tab does not overwrite newer decisions.
  useEffect(() => {
    const follow = (e: StorageEvent) => { if (e.key === KEY) setSaved(load()) }
    addEventListener('storage', follow)
    return () => removeEventListener('storage', follow)
  }, [])
  return [saved, setSaved, failed] as const
}
