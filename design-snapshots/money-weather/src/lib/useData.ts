import { useCallback, useEffect, useRef, useState } from 'react'

/** Loads data again whenever `key` changes; slow answers to an older key are dropped. */
export function useData<T>(load: () => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const latest = useRef(0)
  const loader = useRef(load)
  loader.current = load
  const reload = useCallback(async () => {
    const id = ++latest.current
    try { const d = await loader.current(); if (id === latest.current) { setData(d); setError('') } }
    catch (e) { if (id === latest.current) setError((e as Error).message) }
  }, [])
  useEffect(() => { void reload() }, [key, reload])
  return { data, error, reload, setData }
}
