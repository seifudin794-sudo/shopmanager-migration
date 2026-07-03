'use client'

import { useState, useEffect, useSyncExternalStore } from 'react'
import { useAppStore } from '@/lib/store'
import { useLogin } from '@/lib/use-login'
import { Loader2, Eye, EyeOff, Activity, CreditCard, PieChart } from 'lucide-react'

export function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [bannerImage, setBannerImage] = useState<string | null>(null)
  const [shopName, setShopName] = useState<string | null>(null)
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false)
  const { loading, error, handleLogin } = useLogin()

  useEffect(() => {
    fetch('/api/login-config')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data) {
          setBannerImage(data.data.bannerImage)
          setShopName(data.data.shopName)
        }
      })
      .catch(() => { /* ignore */ })
  }, [])

  if (!mounted) {
    return (
      <div className="h-dvh w-dvw flex items-center justify-center bg-[#FFFAF7]">
        <div className="h-9 w-9 rounded-[10px] bg-gradient-to-br from-[#E07A5F] to-[#D4A574] flex items-center justify-center animate-pulse">
          <span className="text-white font-bold text-base font-['DM_Sans',sans-serif]">M</span>
        </div>
      </div>
    )
  }

  return (
    <div className="h-dvh w-dvw flex overflow-hidden">
      {/* ─── LEFT PANEL ─── */}
      <div className="hidden md:flex md:w-1/2 h-full bg-[#FFFAF7] relative flex-col p-6 lg:p-10 overflow-hidden">
        {/* Decorative blobs */}
        <div className="absolute w-[280px] h-[280px] bg-[rgba(224,122,95,0.08)] rounded-[60%_40%_50%_50%/50%_50%_40%_60%] -top-16 -left-20 blur-[60px] pointer-events-none" />
        <div className="absolute w-[220px] h-[220px] bg-[rgba(212,165,116,0.1)] rounded-[50%_50%_60%_40%/40%_60%_50%_50%] bottom-20 -right-12 blur-[60px] pointer-events-none" />
        <div className="absolute w-[180px] h-[180px] bg-[rgba(230,230,250,0.15)] rounded-[60%_40%_40%_60%/50%_40%_60%_50%] top-[35%] left-[25%] blur-[60px] pointer-events-none" />

        {/* Logo */}
        <div className="relative z-10 flex items-center gap-2.5 shrink-0 animate-[fadeIn_0.5s_ease-out_0.1s_both]">
          <div className="h-9 w-9 rounded-[10px] bg-gradient-to-br from-[#E07A5F] to-[#D4A574] flex items-center justify-center shadow-sm">
            <span className="text-white font-bold text-lg font-['DM_Sans',sans-serif]">M</span>
          </div>
          <span className="font-['DM_Sans',sans-serif] font-bold text-xl text-[#2D3142]">Missanpro</span>
        </div>

        {/* Headline */}
        <div className="relative z-10 mt-8 lg:mt-10 shrink-0 animate-[fadeInUp_0.6s_ease-out_0.2s_both]">
          <h1 className="font-['DM_Sans',sans-serif] font-bold text-[28px] lg:text-[34px] leading-[1.2] text-[#2D3142] tracking-[-0.02em] max-w-[440px]">
            Your Inventory,{'\n'}Your Financial Control
          </h1>
          <p className="mt-3.5 text-sm leading-[1.7] text-[#5A5A66] max-w-[400px] animate-[fadeInUp_0.6s_ease-out_0.35s_both]">
            Missanpro is a modern inventory management system that helps you track stock and get good financial report.
          </p>
        </div>

        {/* Illustration */}
        <div className="relative z-10 flex-1 flex items-center justify-start min-h-0 py-4 lg:ml-40 animate-[fadeIn_0.6s_ease-out_0.45s_both]">
          <img
            src={bannerImage || '/dashboard-scene.png'}
            alt="Inventory Dashboard"
            className="max-w-full w-[500px] h-auto object-contain"
            draggable={false}
          />
        </div>

        {/* Feature Cards */}
        <div className="relative z-10 flex gap-3.5 shrink-0 animate-[fadeInUp_0.6s_ease-out_0.55s_both]">
          <div className="flex-1 bg-white rounded-2xl p-4 text-center shadow-[0_2px_12px_rgba(45,49,66,0.04)] border border-[rgba(224,122,95,0.06)] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(45,49,66,0.08)] transition-all duration-300">
            <div className="h-11 w-11 rounded-xl bg-[rgba(224,122,95,0.12)] flex items-center justify-center mx-auto mb-2.5">
              <Activity className="h-5 w-5 text-[#E07A5F]" />
            </div>
            <p className="font-['DM_Sans',sans-serif] font-semibold text-xs text-[#2D3142]">Real-Time Tracking</p>
          </div>
          <div className="flex-1 bg-white rounded-2xl p-4 text-center shadow-[0_2px_12px_rgba(45,49,66,0.04)] border border-[rgba(224,122,95,0.06)] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(45,49,66,0.08)] transition-all duration-300">
            <div className="h-11 w-11 rounded-xl bg-[rgba(107,193,166,0.15)] flex items-center justify-center mx-auto mb-2.5">
              <CreditCard className="h-5 w-5 text-[#6BC1A6]" />
            </div>
            <p className="font-['DM_Sans',sans-serif] font-semibold text-xs text-[#2D3142]">Unified Management</p>
          </div>
          <div className="flex-1 bg-white rounded-2xl p-4 text-center shadow-[0_2px_12px_rgba(45,49,66,0.04)] border border-[rgba(224,122,95,0.06)] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(45,49,66,0.08)] transition-all duration-300">
            <div className="h-11 w-11 rounded-xl bg-[rgba(176,162,226,0.2)] flex items-center justify-center mx-auto mb-2.5">
              <PieChart className="h-5 w-5 text-[#B0A2E2]" />
            </div>
            <p className="font-['DM_Sans',sans-serif] font-semibold text-xs text-[#2D3142]">Insightful Reports</p>
          </div>
        </div>
      </div>

      {/* ─── RIGHT PANEL ─── */}
      <div className="flex-1 md:w-1/2 h-full bg-gradient-to-br from-[#FFDAB9] via-[#FFE4E1] to-[#E6E6FA] relative flex items-center justify-center overflow-hidden">
        {/* Decorative blobs */}
        <div className="absolute w-[200px] h-[200px] bg-white/35 rounded-full blur-[45px] top-[8%] right-[8%] pointer-events-none" />
        <div className="absolute w-[160px] h-[160px] bg-[rgba(224,122,95,0.12)] rounded-full blur-[40px] bottom-[10%] left-[5%] pointer-events-none" />
        <div className="absolute w-[300px] h-[300px] bg-[rgba(230,230,250,0.25)] rounded-full blur-[60px] top-[20%] -left-[5%] pointer-events-none" />

        {/* Login Card */}
        <div className="relative z-10 w-full max-w-[400px] mx-6 bg-white/[0.92] backdrop-blur-[20px] rounded-[20px] shadow-[0_8px_32px_rgba(45,49,66,0.08),0_2px_8px_rgba(45,49,66,0.04)] p-7 lg:p-9 animate-[slideInRight_0.6s_ease-out_0.15s_both]">

          {/* Mobile-only Logo */}
          <div className="md:hidden flex items-center gap-2.5 mb-5 justify-center">
            <div className="h-9 w-9 rounded-[10px] bg-gradient-to-br from-[#E07A5F] to-[#D4A574] flex items-center justify-center">
              <span className="text-white font-bold text-lg font-['DM_Sans',sans-serif]">M</span>
            </div>
            <span className="font-['DM_Sans',sans-serif] font-bold text-xl text-[#2D3142]">Missanpro</span>
          </div>

          {/* Header */}
          <div className="text-center mb-6">
            <h2 className="font-['DM_Sans',sans-serif] font-bold text-[22px] text-[#2D3142]">Welcome Back!</h2>
            <p className="text-[13px] text-[#8E8E93] mt-1">
              Sign in to continue to {shopName || 'Missanpro'}
            </p>
          </div>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm text-center">
              {error}
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); handleLogin(username, password) }}>
            {/* Username */}
            <div className="mb-4">
              <label htmlFor="username" className="block text-[12.5px] font-medium text-[#5A5A66] mb-1.5">
                Email or Username
              </label>
              <div className="relative">
                <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#C5C5C7] pointer-events-none" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <input
                  id="username"
                  type="text"
                  placeholder="Enter your email or username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={loading}
                  autoComplete="username"
                  className="w-full h-[46px] bg-white border-[1.5px] border-[#E8E8E8] rounded-xl pl-10 pr-4 text-sm text-[#2D3142] placeholder:text-[#C5C5C7] outline-none focus:border-[#E07A5F] focus:shadow-[0_0_0_3px_rgba(224,122,95,0.15)] transition-all disabled:opacity-60 font-['Inter',sans-serif]"
                />
              </div>
            </div>

            {/* Password */}
            <div className="mb-4">
              <label htmlFor="password" className="block text-[12.5px] font-medium text-[#5A5A66] mb-1.5">
                Password
              </label>
              <div className="relative">
                <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#C5C5C7] pointer-events-none" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  autoComplete="current-password"
                  className="w-full h-[46px] bg-white border-[1.5px] border-[#E8E8E8] rounded-xl pl-10 pr-10 text-sm text-[#2D3142] placeholder:text-[#C5C5C7] outline-none focus:border-[#E07A5F] focus:shadow-[0_0_0_3px_rgba(224,122,95,0.15)] transition-all disabled:opacity-60 font-['Inter',sans-serif]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#C5C5C7] hover:text-[#5A5A66] transition-colors"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Remember Me */}
            <div className="flex items-center mb-5">
              <input type="checkbox" id="remember" className="hidden peer" />
              <button
                type="button"
                onClick={() => {
                  const cb = document.getElementById('remember') as HTMLInputElement
                  cb.checked = !cb.checked
                }}
                className="w-[18px] h-[18px] rounded-[5px] border-[1.5px] border-[#E8E8E8] bg-white cursor-pointer transition-all flex items-center justify-center shrink-0 peer-checked:bg-[#E07A5F] peer-checked:border-[#E07A5F] hover:border-[#d4d4d4]"
              >
                <svg className="w-[10px] h-[10px] text-white opacity-0 peer-checked:opacity-100" viewBox="0 0 10 12" fill="none">
                  <path d="M1.5 5L4 8.5L8.5 2" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <label htmlFor="remember" className="text-[12.5px] text-[#5A5A66] cursor-pointer ml-2 select-none font-['Inter',sans-serif]">
                Remember me
              </label>
            </div>

            {/* Sign In Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-[46px] bg-gradient-to-br from-[#E07A5F] to-[#D4A574] text-white font-['DM_Sans',sans-serif] font-semibold text-sm tracking-[0.02em] border-none rounded-xl cursor-pointer shadow-[0_4px_16px_rgba(224,122,95,0.3)] hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(224,122,95,0.4)] active:translate-y-0 transition-all duration-200 flex items-center justify-center disabled:opacity-70"
            >
              {loading ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Signing in...</>
              ) : (
                'SIGN IN'
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="flex items-center gap-4 my-[18px]">
            <div className="flex-1 h-px bg-[#E8E8E8]" />
            <span className="text-xs text-[#C5C5C7] font-['Inter',sans-serif]">or</span>
            <div className="flex-1 h-px bg-[#E8E8E8]" />
          </div>

          {/* Google Login */}
          <button
            type="button"
            className="w-full h-[46px] bg-white text-[#2D3142] font-['DM_Sans',sans-serif] font-medium text-sm border-[1.5px] border-[#E8E8E8] rounded-xl cursor-pointer hover:border-[#D4D4D4] hover:bg-[#FAFAFA] hover:shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition-all flex items-center justify-center gap-2.5"
          >
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            <span>Sign in with Google</span>
          </button>

          {/* Copyright */}
          <p className="text-center mt-5 text-[11.5px] text-[#8E8E93] font-['Inter',sans-serif]">
            &copy; {new Date().getFullYear()} Missanpro. All rights reserved.
          </p>
        </div>
      </div>
    </div>
  )
}