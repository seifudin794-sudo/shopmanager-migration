'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { useAppStore } from '@/lib/store'
import { toast } from '@/hooks/use-toast'
import { Badge } from '@/components/ui/badge'
import { User, Lock, Save, Shield } from 'lucide-react'

export function OwnerProfile() {
  const user = useAppStore((s) => s.user)

  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName || '',
    email: (user as unknown as Record<string, unknown>)?.email as string || '',
    phone: (user as unknown as Record<string, unknown>)?.phone as string || '',
  })

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })

  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSaveProfile = async () => {
    try {
      setSavingProfile(true)
      setError(null)

      const response = await fetch('/api/owner/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileForm),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to update profile')
      }

      toast({ title: 'Profile Updated', description: 'Your profile has been saved.' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setSavingProfile(false)
    }
  }

  const handleChangePassword = async () => {
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError('New passwords do not match')
      return
    }
    if (passwordForm.newPassword.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }
    if (!passwordForm.currentPassword) {
      setError('Current password is required')
      return
    }

    try {
      setSavingPassword(true)
      setError(null)

      const response = await fetch('/api/owner/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'changePassword',
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to change password')
      }

      toast({ title: 'Password Changed', description: 'Your password has been updated.' })
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setSavingPassword(false)
    }
  }

  const initials = user?.fullName
    ? user.fullName.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : user?.username?.slice(0, 2).toUpperCase() || 'OW'

  const lightInputClass = 'bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="text-gray-900 text-xl font-bold">Profile Settings</h1>
        <p className="text-gray-500 text-sm mt-1">Manage your account settings</p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
          {error}
        </div>
      )}

      {/* Profile Header */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16 border-2 border-sky-200">
              <AvatarFallback className="bg-sky-100 text-sky-700 text-xl">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div>
              <h2 className="text-xl font-semibold text-gray-900">{user?.fullName || 'Owner'}</h2>
              <p className="text-sm text-gray-500">@{user?.username}</p>
              <Badge className="mt-1 bg-sky-100 text-sky-700 border-sky-200">
                <Shield className="h-3 w-3 mr-1" />
                Owner
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Edit Profile */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
        <CardHeader>
          <CardTitle className="text-sky-700 text-sm font-semibold uppercase tracking-wider flex items-center gap-2">
            <User className="h-4 w-4" />
            Profile Information
          </CardTitle>
          <CardDescription className="text-gray-500">Update your personal information</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label className="text-gray-700 text-sm font-medium">Full Name</Label>
            <Input
              value={profileForm.fullName}
              onChange={(e) => setProfileForm((f) => ({ ...f, fullName: e.target.value }))}
              placeholder="Your full name"
              className={lightInputClass}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-gray-700 text-sm font-medium">Email</Label>
            <Input
              type="email"
              value={profileForm.email}
              onChange={(e) => setProfileForm((f) => ({ ...f, email: e.target.value }))}
              placeholder="your@email.com"
              className={lightInputClass}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-gray-700 text-sm font-medium">Phone</Label>
            <Input
              value={profileForm.phone}
              onChange={(e) => setProfileForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="+254 712 345678"
              className={lightInputClass}
            />
          </div>

          <Button
            onClick={handleSaveProfile}
            disabled={savingProfile}
            className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-4 py-2.5 font-medium shadow-sm"
          >
            <Save className="h-4 w-4 mr-2" />
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </Button>
        </CardContent>
      </Card>

      <Separator className="bg-gray-200" />

      {/* Change Password */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
        <CardHeader>
          <CardTitle className="text-gray-500 text-sm font-semibold uppercase tracking-wider flex items-center gap-2">
            <Lock className="h-4 w-4" />
            Change Password
          </CardTitle>
          <CardDescription className="text-gray-500">Update your password to keep your account secure</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label className="text-gray-700 text-sm font-medium">Current Password</Label>
            <Input
              type="password"
              value={passwordForm.currentPassword}
              onChange={(e) => setPasswordForm((f) => ({ ...f, currentPassword: e.target.value }))}
              placeholder="Enter current password"
              className={lightInputClass}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-gray-700 text-sm font-medium">New Password</Label>
            <Input
              type="password"
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm((f) => ({ ...f, newPassword: e.target.value }))}
              placeholder="Minimum 6 characters"
              className={lightInputClass}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-gray-700 text-sm font-medium">Confirm New Password</Label>
            <Input
              type="password"
              value={passwordForm.confirmPassword}
              onChange={(e) => setPasswordForm((f) => ({ ...f, confirmPassword: e.target.value }))}
              placeholder="Re-enter new password"
              className={lightInputClass}
            />
          </div>

          <Button
            onClick={handleChangePassword}
            disabled={savingPassword}
            className="bg-red-500 hover:bg-red-600 text-white rounded-lg px-4 py-2.5 font-medium shadow-sm"
          >
            <Lock className="h-4 w-4 mr-2" />
            {savingPassword ? 'Changing...' : 'Change Password'}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
