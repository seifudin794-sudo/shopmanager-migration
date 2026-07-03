'use client'

import { useState, useEffect, useSyncExternalStore, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { MIcon } from '@/components/m-icon'
import { LogIn, Loader2, Eye, EyeOff, Shield } from 'lucide-react'

export default function OwnerLoginPage() {
  const router = useRouter()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null)
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false)

  useEffect(() => {
    fetch('/api/setup')
      .then(r => r.json())
      .then(data => { if (data.needsSetup) setNeedsSetup(true) })
      .catch(() => {})
  }, [])

  const handleLogin = useCallback(async () => {
    if (!username || !password) {
      setError('Please enter both username and password')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, loginContext: 'owner' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Login failed')

      // Token is now set as httpOnly cookie by the server — no client-side storage
      // Just redirect; /api/auth/me will verify the cookie on page load
      window.location.href = '/'
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }, [username, password])

  if (needsSetup) {
    return (
      <div className="h-dvh flex items-center justify-center bg-gradient-to-br from-white via-slate-50 to-sky-50/30 p-5">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-100 p-8 max-w-sm w-full text-center">
          <Shield className="h-12 w-12 text-[#2c5282] mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-900 mb-2">Setup Required</h2>
          <p className="text-sm text-slate-500 mb-6">No owner account exists yet. Please complete the initial setup first.</p>
          <Button onClick={() => window.location.href = '/'} className="w-full bg-gradient-to-r from-[#2c5282] to-[#1a365d] text-white font-semibold rounded-xl">
            Go to Setup
          </Button>
        </div>
      </div>
    )
  }

  if (!mounted) {
    return (
      <div className="h-dvh flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100">
        <div className="h-10 w-10 rounded-full bg-gradient-to-br from-[#2c5282] to-[#1a365d] flex items-center justify-center animate-pulse">
          <MIcon className="h-5 w-5 text-white" />
        </div>
      </div>
    )
  }

  return (
    <div className="h-dvh flex items-center justify-center bg-gradient-to-br from-white via-slate-50 to-sky-50/30 p-5 relative overflow-hidden">
      <div className="absolute top-0 right-0 w-64 h-64 bg-sky-100/30 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
      <div className="absolute bottom-0 left-0 w-48 h-48 bg-emerald-100/20 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2" />

      <div className="relative z-10 w-full max-w-sm">
        <div className="flex items-center gap-3 mb-8 justify-center">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#2c5282] to-[#1a365d] flex items-center justify-center shadow-lg shadow-[#2c5282]/20">
            <MIcon className="h-6 w-6 text-white" />
          </div>
        </div>
        <h1 className="text-2xl font-bold text-slate-900 text-center mb-1">Missanpro</h1>
        <p className="text-sm text-slate-500 text-center mb-8">System Administration</p>

        <div className="bg-white rounded-2xl shadow-xl border border-slate-100 p-6">
          <div className="flex items-center gap-2 mb-5 justify-center">
            <Shield className="h-5 w-5 text-[#2c5282]" />
            <h2 className="text-lg font-semibold text-slate-900">Owner Login</h2>
          </div>

          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={(e) => { e.preventDefault(); handleLogin() }} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="owner-username" className="text-sm font-medium text-slate-700">Username</Label>
              <Input
                id="owner-username"
                placeholder="Enter your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                disabled={loading}
                className="h-11 bg-slate-50/80 border-slate-200 focus:border-[#2c5282] focus:ring-[#2c5282]/20 transition-all rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="owner-password" className="text-sm font-medium text-slate-700">Password</Label>
              <div className="relative">
                <Input
                  id="owner-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  disabled={loading}
                  className="h-11 pr-10 bg-slate-50/80 border-slate-200 focus:border-[#2c5282] focus:ring-[#2c5282]/20 transition-all rounded-xl"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-11 bg-gradient-to-r from-[#2c5282] to-[#1a365d] hover:from-[#1a365d] hover:to-[#153e75] text-white font-semibold rounded-xl shadow-lg shadow-[#2c5282]/20 transition-all hover:shadow-xl hover:shadow-[#2c5282]/30 active:scale-[0.98]"
              disabled={loading}
            >
              {loading ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Signing in...</>
              ) : (
                <><LogIn className="h-4 w-4 mr-2" />Sign In</>
              )}
            </Button>
          </form>
        </div>

        <p className="mt-4 text-center text-[11px] text-slate-400">Secured with end-to-end encryption</p>
      </div>
    </div>
  )
}