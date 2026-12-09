'use client'

import { useEffect, useState } from 'react'

/** Hora atual que se renova a cada `intervalMs` (padrão: 1 minuto), para estados que vencem com o tempo. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}
