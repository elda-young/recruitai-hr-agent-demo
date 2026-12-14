import { createContext, useContext } from 'react'

export const MetaCtx = createContext<any>(null)
export const useMeta = () => useContext(MetaCtx)

export function useHashRoute() {
  const raw = window.location.hash.replace(/^#/, '') || '/dashboard'
  const [pathPart, queryPart] = raw.split('?')
  const segments = pathPart.split('/').filter(Boolean)
  const params = new URLSearchParams(queryPart || '')
  return { path: pathPart || '/dashboard', segments, params }
}
