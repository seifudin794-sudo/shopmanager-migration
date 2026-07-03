'use client'

import { useState, useEffect, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { UserCircle, Save, Camera, Lock, Shield, Mail, Phone, User, Calendar } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'

export function ShopProfile() {
  const { user } = useAppStore()

  const [fullName, setFullName] = useState(user?.fullName || '')
  const [email, setEmail] = useState(user?.email || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [saving, setSaving] = useState(false)

  // Change password
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)

  const initials = user?.fullName
    ? user.fullName.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : user?.username?.slice(0, 2).toUpperCase() || 'U'

  const roleBadgeStyle: Record<string, string> = {
    superadmin: 'bg-red-100 text-red-700 border border-red-200',
    admin: 'bg-blue-100 text-blue-700 border border-blue-200',
    subadmin: 'bg-gray-100 text-gray-700 border border-gray-200',
  }

  // Listen for shop-refresh event
  useEffect(() => {
    const handler = () => {
      // Could refresh profile data here if needed
    }
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [])

  const handleSaveProfile = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/shop/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, phone }),
      })
      if (res.ok) {
        toast.success('Profile updated successfully')
      } else {
        toast.error('Failed to update profile')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match')
      return
    }
    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters')
      return
    }
    setChangingPassword(true)
    try {
      const res = await fetch('/api/shop/profile/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      if (res.ok) {
        toast.success('Password changed successfully')
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to change password')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setChangingPassword(false)
    }
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
        <UserCircle className="h-6 w-6 text-[#e94560]" />
        Profile
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* User Info Card */}
        <Card className="shadow-sm">
          <CardContent className="pt-6">
            <div className="flex flex-col items-center space-y-4">
              <div className="relative">
                <Avatar className="h-24 w-24 ring-4 ring-[#e94560]/20">
                  <AvatarImage src={user?.profilePhoto} />
                  <AvatarFallback className="bg-[#1e293b] text-white text-2xl font-bold">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <button className="absolute bottom-0 right-0 bg-[#e94560] text-white rounded-full p-1.5 shadow-md hover:bg-[#d63850] transition-colors">
                  <Camera className="h-3 w-3" />
                </button>
              </div>

              <div className="text-center space-y-1">
                <h3 className="text-lg font-bold text-gray-900">{user?.fullName || user?.username}</h3>
                <p className="text-sm text-gray-500">@{user?.username}</p>
                <Badge className={`${roleBadgeStyle[user?.role || ''] || 'bg-gray-100 text-gray-700'} text-xs px-3 py-1 rounded-full font-medium`}>
                  <Shield className="h-3 w-3 mr-1" />
                  {(user?.role?.charAt(0) || '').toUpperCase() + (user?.role?.slice(1) || '')}
                </Badge>
              </div>

              <Separator className="w-full" />

              <div className="w-full space-y-3">
                <div className="flex items-center gap-3 text-sm">
                  <Mail className="h-4 w-4 text-gray-400 flex-shrink-0" />
                  <span className="text-gray-600 truncate">{user?.email || 'No email set'}</span>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <Phone className="h-4 w-4 text-gray-400 flex-shrink-0" />
                  <span className="text-gray-600">{user?.phone || 'No phone set'}</span>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <Shield className="h-4 w-4 text-gray-400 flex-shrink-0" />
                  <span className="text-gray-600">{user?.role || 'N/A'}</span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Edit Profile Card */}
        <Card className="shadow-sm">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base flex items-center gap-2">
              <User className="h-4 w-4 text-[#e94560]" />
              Personal Information
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div>
              <Label>Username</Label>
              <Input value={user?.username || ''} readOnly className="bg-gray-50 mt-1 text-gray-500" />
              <p className="text-xs text-gray-400 mt-1">Username cannot be changed</p>
            </div>
            <div>
              <Label>Full Name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label>Role</Label>
              <Input value={user?.role || ''} readOnly className="bg-gray-50 mt-1 text-gray-500" />
            </div>
            <Button className="w-full bg-[#e94560] hover:bg-[#d63850]" onClick={handleSaveProfile} disabled={saving}>
              <Save className="h-4 w-4 mr-2" />
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </CardContent>
        </Card>

        {/* Change Password Card */}
        <Card className="shadow-sm">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#e94560]" />
              Change Password
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div>
              <Label>Current Password</Label>
              <Input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1"
                placeholder="Enter current password"
              />
            </div>
            <div>
              <Label>New Password</Label>
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1"
                placeholder="Enter new password"
              />
              {newPassword && newPassword.length < 6 && (
                <p className="text-xs text-amber-600 mt-1">Password must be at least 6 characters</p>
              )}
            </div>
            <div>
              <Label>Confirm New Password</Label>
              <Input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1"
                placeholder="Confirm new password"
              />
              {newPassword && confirmPassword && newPassword !== confirmPassword && (
                <p className="text-xs text-red-600 mt-1">Passwords do not match</p>
              )}
              {newPassword && confirmPassword && newPassword === confirmPassword && newPassword.length >= 6 && (
                <p className="text-xs text-emerald-600 mt-1">Passwords match ✓</p>
              )}
            </div>

            <Separator />

            <Button
              className="w-full bg-[#1e293b] hover:bg-[#2d3a4f]"
              onClick={handleChangePassword}
              disabled={changingPassword || !currentPassword || !newPassword || !confirmPassword || newPassword !== confirmPassword}
            >
              <Lock className="h-4 w-4 mr-2" />
              {changingPassword ? 'Changing...' : 'Change Password'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
