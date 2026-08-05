'use client'

import { useEffect } from 'react'
import { initTrellisBeacon } from '@/trellis-beacon'

export function TrellisBeacon() {
  useEffect(() => {
    initTrellisBeacon()
  }, [])
  return null
}
