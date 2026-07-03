'use client'

import { useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'

export function useLogin() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const login = useAppStore((s) => s.login)
  const setCurrentShop = useAppStore((s) => s.setCurrentShop)
  const setMyShops = useAppStore((s) => s.setMyShops)

  const handleLogin = useCallback(async (username: string, password: string) => {
    setError(null)
    if (!username.trim() || !password.trim()) {
      setError('Please enter username and password')
      return
    }

    try {
      setLoading(true)
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, loginContext: 'shop' }),
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Login failed')

      const loginUser = data.data.user
      // Token is now set as httpOnly cookie by the server — no client-side storage
      login(loginUser)

      // Fetch shops (cookie is sent automatically)
      try {
        const myShopsRes = await fetch('/api/shop/my-shops')
        if (myShopsRes.ok) {
          const shopsData = await myShopsRes.json()
          const shops = shopsData.data || shopsData.shops || []
          if (Array.isArray(shops) && shops.length > 0) {
            setMyShops(shops)
            const persistedId = localStorage.getItem('sm_currentShopId')
            const primaryShop = shops.find((s: { id: string }) => s.id === persistedId) || shops.find((s: { id: string }) => s.id === loginUser.shopId) || shops[0]
            setCurrentShop(primaryShop)
            if (typeof window !== 'undefined') localStorage.setItem('sm_currentShopId', primaryShop.id)
          }
        }
      } catch {
        if (loginUser.shopId) {
          try {
            const shopRes = await fetch(`/api/shop/management?shopId=${loginUser.shopId}`)
            if (shopRes.ok) {
              const shopData = await shopRes.json()
              const shopInfo = shopData.shop || shopData.data || shopData
              if (shopInfo && shopInfo.id) setCurrentShop(shopInfo)
            }
          } catch { /* continue */ }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }, [login, setCurrentShop, setMyShops])

  return { loading, error, handleLogin }
}