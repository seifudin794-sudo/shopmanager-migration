'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { MIcon } from '@/components/m-icon'
import { UserPlus, Loader2, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { useAppStore } from '@/lib/store'

export function SetupPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const login = useAppStore((s) => s.login)

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!username.trim() || !password.trim() || !fullName.trim()) {
      setError('All fields are required')
      return
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, fullName }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Setup failed')

      const userData = data.data.user
      // Cookie is set by server, just update the store
      login(userData)
      window.location.href = '/'
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-white via-slate-50 to-sky-50/30 p-5">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="flex items-center gap-3 mb-6 justify-center">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-[#2c5282] to-[#1a365d] flex items-center justify-center shadow-lg shadow-[#2c5282]/20">
            <MIcon className="h-7 w-7 text-white" />
          </div>
        </div>

        <h1 className="text-2xl font-bold text-slate-900 text-center mb-1">Missanpro</h1>
        <p className="text-sm text-slate-500 text-center mb-8">Create your owner account to get started</p>

        <div className="bg-white rounded-2xl shadow-xl border border-slate-100 p-6">
          <div className="flex items-center gap-2 mb-5">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-semibold text-slate-900">Initial Setup</h2>
          </div>

          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSetup} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="setup-name" className="text-sm font-medium text-slate-700">Full Name</Label>
              <Input
                id="setup-name"
                placeholder="Your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={loading}
                className="h-11 bg-slate-50/80 border-slate-200 focus:border-[#2c5282] focus:ring-[#2c5282]/20 rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="setup-username" className="text-sm font-medium text-slate-700">Username</Label>
              <Input
                id="setup-username"
                placeholder="Choose a username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().trim())}
                autoComplete="username"
                disabled={loading}
                className="h-11 bg-slate-50/80 border-slate-200 focus:border-[#2c5282] focus:ring-[#2c5282]/20 rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="setup-password" className="text-sm font-medium text-slate-700">Password</Label>
              <div className="relative">
                <Input
                  id="setup-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Min 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  disabled={loading}
                  className="h-11 pr-10 bg-slate-50/80 border-slate-200 focus:border-[#2c5282] focus:ring-[#2c5282]/20 rounded-xl"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-11 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-semibold rounded-xl shadow-lg shadow-emerald-600/20 transition-all hover:shadow-xl active:scale-[0.98]"
              disabled={loading}
            >
              {loading ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Creating account...</>
              ) : (
                <><UserPlus className="h-4 w-4 mr-2" />Create Owner Account</>
              )}
            </Button>
          </form>
        </div>

        <p className="mt-4 text-center text-xs text-slate-400">This is a one-time setup. You can add more users later.</p>
      </div>
    </div>
  )
}