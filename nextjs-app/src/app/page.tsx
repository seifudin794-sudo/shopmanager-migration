'use client'

import { useEffect, useState, lazy, Suspense } from 'react'
import { useAppStore, hydrateStore } from '@/lib/store'
import { SetupPage } from '@/components/setup-page'

// Lazy load heavy components to reduce initial compilation memory
const LoginPage = lazy(() =>
  import('@/components/login').then((m) => ({ default: m.LoginPage }))
)
const OwnerLayout = lazy(() =>
  import('@/components/owner/owner-layout').then((m) => ({ default: m.OwnerLayout }))
)
const ShopLayout = lazy(() =>
  import('@/components/shop/shop-layout').then((m) => ({ default: m.ShopLayout }))
)

function LoadingScreen() {
  return (
    <div className="h-dvh w-dvw flex items-center justify-center bg-[#FFFAF7]">
      <div className="flex flex-col items-center gap-4">
        <div className="h-14 w-14 rounded-[10px] bg-gradient-to-br from-[#E07A5F] to-[#D4A574] flex items-center justify-center animate-pulse shadow-lg shadow-[#E07A5F]/20">
          <span className="text-white font-bold text-2xl font-['DM_Sans',sans-serif]">M</span>
        </div>
        <p className="text-sm text-[#5A5A66] font-medium font-['Inter',sans-serif]">Loading Missanpro...</p>
      </div>
    </div>
  )
}

function DocsViewer() {
  const [text, setText] = useState('Loading documentation...')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch('/api/docs').then(r => r.text()).then(t => setText(t))
  }, [])

  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <div className="sticky top-0 z-50 bg-gray-900 border-b border-gray-800 px-4 py-3 flex items-center justify-between">
        <h1 className="text-lg font-bold text-white">Missanpro Documentation</h1>
        <div className="flex gap-2">
          <button onClick={handleCopy} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-medium transition-colors">
            {copied ? 'Copied!' : 'Copy All'}
          </button>
        </div>
      </div>
      <pre className="p-4 text-xs leading-relaxed whitespace-pre-wrap font-mono text-gray-300 max-w-5xl mx-auto">
        {text}
      </pre>
    </div>
  )
}

function AppContent() {
  // Missanpro SaaS - Main Entry Point
  const { currentView, isAuthenticated, user, login, setCurrentShop, setCurrentView, setMyShops } = useAppStore()
  const [loading, setLoading] = useState(true)
  const [needsSetup, setNeedsSetup] = useState(false)

  // Hydrate store from localStorage on mount (prevents hydration mismatch)
  useEffect(() => {
    hydrateStore()
  }, [])

  // Single unified auth + shop initialization flow.
  // Token is now in an httpOnly cookie — the browser sends it automatically.
  // We just call /api/auth/me to verify the session exists.
  useEffect(() => {
    let cancelled = false

    async function init() {
      try {
        // Step 0: Check if first-time setup is needed
        try {
          const setupRes = await fetch('/api/setup')
          if (setupRes.ok) {
            const setupData = await setupRes.json()
            if (setupData.needsSetup) {
              if (!cancelled) {
                setNeedsSetup(true)
                setLoading(false)
              }
              return
            }
          }
        } catch {
          // If setup check fails, continue with normal auth flow
        }

        // Step 1: Verify session via httpOnly cookie (no Authorization header needed)
        const response = await fetch('/api/auth/me')
        if (!response.ok || cancelled) {
          setLoading(false)
          return
        }

        const data = await response.json()
        const userData = data.data?.user || data.user

        // Step 2: Read the persisted shop ID BEFORE calling login()
        const persistedShopId = typeof window !== 'undefined' ? localStorage.getItem('sm_currentShopId') : null

        // Step 3: Login (sets user, isAuthenticated in store — no token)
        login(userData)

        // Step 4: Fetch all shops for this user (cookie sent automatically)
        let shops: any[] = []
        try {
          const myShopsRes = await fetch('/api/shop/my-shops')
          if (myShopsRes.ok && !cancelled) {
            const shopsData = await myShopsRes.json()
            shops = shopsData.data || shopsData.shops || []
          }
        } catch {
          // shops fetch failed, continue with empty
        }

        if (cancelled) return

        if (Array.isArray(shops) && shops.length > 0) {
          setMyShops(shops)

          // CRITICAL: Pick the correct shop with strict priority:
          // 1. localStorage persisted ID (from switchShop) — HIGHEST PRIORITY
          // 2. user.shopId from database (default assignment)
          // 3. First shop in the list
          const selectedShop =
            shops.find((s: { id: string }) => s.id === persistedShopId) ||
            shops.find((s: { id: string }) => s.id === userData.shopId) ||
            shops[0]

          setCurrentShop(selectedShop)
        } else if (userData.shopId) {
          // Fallback: fetch the single shop the user is assigned to
          try {
            const shopRes = await fetch(`/api/shop/management?shopId=${userData.shopId}`)
            if (shopRes.ok && !cancelled) {
              const shopData = await shopRes.json()
              const shopInfo = shopData.shop || shopData.data || shopData
              if (shopInfo && shopInfo.id) {
                setMyShops([shopInfo])
                setCurrentShop(shopInfo)
              }
            }
          } catch {
            // Single shop fetch failed, continue anyway
          }
        }
      } catch {
        // Session verification failed — show login
      }

      if (!cancelled) setLoading(false)
    }

    init()
    return () => { cancelled = true }
  }, []) // Run ONCE on mount

  if (loading) {
    return <LoadingScreen />
  }

  if (needsSetup) {
    return <SetupPage />
  }

  if (!isAuthenticated) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <LoginPage />
      </Suspense>
    )
  }

  if (currentView === 'owner') {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <OwnerLayout />
      </Suspense>
    )
  }

  if (currentView === 'shop') {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <ShopLayout />
      </Suspense>
    )
  }

  // Fallback based on role
  if (user?.role === 'owner') {
    setCurrentView('owner')
    return (
      <Suspense fallback={<LoadingScreen />}>
        <OwnerLayout />
      </Suspense>
    )
  }

  return (
    <Suspense fallback={<LoadingScreen />}>
      <ShopLayout />
    </Suspense>
  )
}

export default function Home() {
  const [showDocs, setShowDocs] = useState(false)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('docs=1')) {
      setShowDocs(true)
    }
  }, [])
  if (showDocs) return <DocsViewer />
  return <AppContent />
}