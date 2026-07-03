'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useLogin } from '@/lib/use-login'
import { Shield, LogIn, Loader2, Eye, EyeOff } from 'lucide-react'

export default function OwnersLoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const { loading, error, handleLogin } = useLogin()

  return (
    <div className="h-dvh flex items-center justify-center bg-gradient-to-br from-slate-50 via-slate-100 to-slate-50 p-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-br from-[#1e3a5f] via-[#2c5282] to-[#1a365d] px-8 pt-8 pb-10 text-center">
            <div className="h-16 w-16 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center mx-auto mb-4 shadow-lg">
              <Shield className="h-8 w-8 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">ShopManager</h1>
            <p className="text-sm text-sky-200/70 mt-1">System Administration</p>
          </div>

          {/* Form */}
          <div className="px-8 pt-6 pb-8">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-slate-900">Owner Login</h2>
              <p className="text-slate-500 text-sm mt-0.5">Sign in to manage your system</p>
            </div>

            {error && (
              <Alert variant="destructive" className="mb-4">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={(e) => { e.preventDefault(); handleLogin(username, password) }} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="owner-username" className="text-sm font-medium text-slate-700">Username</Label>
                <Input
                  id="owner-username"
                  placeholder="Enter your username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  disabled={loading}
                  className="h-11 bg-slate-50/80 border-slate-200 focus:border-[#2c5282] focus:ring-[#2c5282]/20 rounded-xl"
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
                    className="h-11 pr-10 bg-slate-50/80 border-slate-200 focus:border-[#2c5282] focus:ring-[#2c5282]/20 rounded-xl"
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
        </div>

        <p className="mt-4 text-center text-[11px] text-slate-400">
          &copy; {new Date().getFullYear()} ShopManager. All rights reserved.
        </p>
      </div>
    </div>
  )
}
