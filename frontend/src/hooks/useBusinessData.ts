import { useEffect, useRef, useState } from 'react'
import { doc, onSnapshot, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { demoData, migrateBusinessDataToUsd, readLocalData } from '../lib/business'
import type { BusinessData } from '../types'

const emptyData: BusinessData = { currency: 'USD', products: [], transactions: [], stockMovements: [] }

export function useBusinessData(uid?: string) {
  const database = db
  const key = `warungmate:${uid ?? 'demo'}:business`
  const fallback = uid ? emptyData : demoData
  const [data, setData] = useState<BusinessData>(() => readLocalData(key, fallback))
  const dataRef = useRef(data)
  const [ready, setReady] = useState(!uid || !database)
  const [syncError, setSyncError] = useState('')

  useEffect(() => {
    setData(readLocalData(key, fallback))
    setReady(!uid || !database)
    setSyncError('')
    if (!uid || !database) return

    return onSnapshot(doc(database, 'users', uid, 'business', 'state'), (snapshot) => {
      if (snapshot.exists()) {
        const remote = snapshot.data() as BusinessData
        const normalized = migrateBusinessDataToUsd({ ...remote, stockMovements: remote.stockMovements ?? [] })
        if (normalized.products && normalized.transactions && JSON.stringify(dataRef.current) !== JSON.stringify(normalized)) setData(normalized)
      }
      setReady(true)
    }, () => {
      setSyncError('Data is not synced. Check your connection and Firestore rules.')
      setReady(true)
    })
  }, [key, uid])

  useEffect(() => {
    dataRef.current = data
    localStorage.setItem(key, JSON.stringify(data))
    if (!ready || !uid || !database) return
    const timer = window.setTimeout(() => {
      setDoc(doc(database, 'users', uid, 'business', 'state'), data)
        .then(() => setSyncError(''))
        .catch(() => setSyncError('Data is saved on this device but has not synced to Firestore yet.'))
    }, 350)
    return () => window.clearTimeout(timer)
  }, [data, key, ready, uid])

  return { data, setData, syncError }
}
