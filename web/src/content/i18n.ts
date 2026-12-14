import { useEffect, useSyncExternalStore } from 'react'
import { en } from './en'
import { ru } from './ru'
import { polarization } from './polarization'
import { polarizationRu } from './polarization-ru'
import { uiEn, uiRu } from './ui'
import { libraryEn, libraryRu } from './library'
import { atomic } from './atomic'
import { atomicRu } from './atomic-ru'

export type Language = 'en' | 'ru'
export const languageKey = 'wave2d.language'
export function readSavedLanguage(): Language {
  try { return window.localStorage.getItem(languageKey) === 'ru' ? 'ru' : 'en' } catch { return 'en' }
}
let language: Language = readSavedLanguage()
const listeners = new Set<() => void>()
export const getLanguage = () => language
export function setLanguage(value: Language) {
  language = value
  try { window.localStorage.setItem(languageKey, value) } catch { /* The lecture remains usable when storage is unavailable. */ }
  if (typeof document !== 'undefined') document.documentElement.lang = value
  listeners.forEach(listener => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  const storage = (event: StorageEvent) => {
    if (event.key !== languageKey && event.key !== null) return
    language = readSavedLanguage()
    listeners.forEach(notify => notify())
  }
  window.addEventListener('storage', storage)
  return () => { listeners.delete(listener); window.removeEventListener('storage', storage) }
}
export function useLanguage() {
  const value = useSyncExternalStore(subscribe, getLanguage, () => 'en' as Language)
  useEffect(() => { document.documentElement.lang = value }, [value])
  return value
}
export const getCopy = () => language === 'ru' ? ru : en
export function useCopy() { useLanguage(); return getCopy() }
export function usePolarization() { return useLanguage() === 'ru' ? polarizationRu : polarization }
export function useUi() { return useLanguage() === 'ru' ? uiRu : uiEn }
export function useLibrary() { return useLanguage() === 'ru' ? libraryRu : libraryEn }

export function useAtomic() { return useLanguage() === 'ru' ? atomicRu : atomic }
