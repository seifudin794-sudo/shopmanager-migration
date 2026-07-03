'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { useAppStore } from '@/lib/store'
import { SHOP_MODULES, SHOP_CATEGORIES, SUBSCRIPTION_PLANS } from '@/lib/auth'
import { toast } from '@/hooks/use-toast'
import {
  Store,
  CreditCard,
  UserCog,
  MapPin,
  LayoutGrid,
  ChevronRight,
  ChevronLeft,
  Check,
  Zap,
  DollarSign,
  UserPlus,
  Users,
  Loader2,
  ShieldHalf,
} from 'lucide-react'

interface ExistingSuperAdmin {
  id: string
  username: string
  fullName: string
  shopCount: number
}

interface ShopCategory {
  id: string
  name: string
  icon: string
  sortOrder: number
}

interface Location {
  id: string
  country: string
  city: string
  sortOrder: number
}

interface ShopForm {
  name: string
  category: string
  phone: string
  email: string
  country: string
  city: string
  location: string
  subLocation: string
  planId: string
  customPrice: string
  modules: Record<string, boolean>
  superAdminFullName: string
  superAdminUsername: string
  superAdminPassword: string
  superAdminEmail: string
  superAdminPhone: string
  adminMode: 'create' | 'existing'
  existingSuperAdminId: string
}

const initialModules: Record<string, boolean> = {}
SHOP_MODULES.forEach((m) => {
  initialModules[m.id] = m.defaultEnabled
})

const initialForm: ShopForm = {
  name: '',
  category: '',
  phone: '',
  email: '',
  country: 'Kenya',
  city: '',
  location: '',
  subLocation: '',
  planId: '',
  customPrice: '',
  modules: { ...initialModules },
  superAdminFullName: '',
  superAdminUsername: '',
  superAdminPassword: '',
  superAdminEmail: '',
  superAdminPhone: '',
  adminMode: 'create',
  existingSuperAdminId: '',
}

const steps = [
  { label: 'Shop Info', icon: <Store className="h-5 w-5" /> },
  { label: 'Location', icon: <MapPin className="h-5 w-5" /> },
  { label: 'Subscription', icon: <CreditCard className="h-5 w-5" /> },
  { label: 'Modules', icon: <LayoutGrid className="h-5 w-5" /> },
  { label: 'Super Admin', icon: <UserCog className="h-5 w-5" /> },
]

export function RegisterShop() {
  const [form, setForm] = useState<ShopForm>(initialForm)
  const [step, setStep] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [existingSuperadmins, setExistingSuperadmins] = useState<ExistingSuperAdmin[]>([])
  const [loadingSuperadmins, setLoadingSuperadmins] = useState(false)
  const [dbCategories, setDbCategories] = useState<ShopCategory[]>([])
  const [dbLocations, setDbLocations] = useState<Location[]>([])

  const setOwnerPage = useAppStore((s) => s.setOwnerPage)
  const isSubOwner = useAppStore((s) => s.isSubOwner)()

  // For sub-owners: skip step 4 (shop auto-assigns to them)
  // For full owners: show all 5 steps
  const totalSteps = isSubOwner ? 4 : 5

  // Fetch existing superadmins on mount (full owners only)
  useEffect(() => {
    async function fetchSuperadmins() {
      if (isSubOwner) return
      setLoadingSuperadmins(true)
      try {
        const res = await fetch('/api/owner/superadmins')
        if (res.ok) {
          const data = await res.json()
          setExistingSuperadmins(data.superadmins || [])
        }
      } catch {
        // Silently fail — user can still create new superadmin
      } finally {
        setLoadingSuperadmins(false)
      }
    }
    fetchSuperadmins()
  }, [isSubOwner])

  // Fetch categories and locations from DB
  useEffect(() => {
    async function fetchOptions() {
      try {
        const [catRes, locRes] = await Promise.all([
          fetch('/api/owner/categories', { }),
          fetch('/api/owner/locations', { }),
        ])
        if (catRes.ok) {
          const catData = await catRes.json()
          // Map DB categories, preserving original SHOP_CATEGORIES IDs when possible
          const nameToId = new Map(SHOP_CATEGORIES.map((sc) => [sc.name.toLowerCase(), sc.id]))
          setDbCategories((catData.data || []).map((c: { id: string; name: string; icon: string }) => {
            const origId = nameToId.get(c.name.toLowerCase())
            return { id: origId || c.id, name: c.name, icon: c.icon }
          }))
        }
        if (locRes.ok) {
          const locData = await locRes.json()
          setDbLocations(locData.data || [])
        }
      } catch {
        // Silently fail — fallback to hardcoded options
      }
    }
    fetchOptions()
  }, [])

  // Merge DB categories with hardcoded fallback
  const allCategories = dbCategories.length > 0
    ? dbCategories.map((c) => ({ id: c.id, name: c.name, icon: c.icon }))
    : SHOP_CATEGORIES

  // Get unique countries and cities from DB locations
  const dbCountries = [...new Set(dbLocations.map((l) => l.country))].sort()
  const dbCities = [...new Set(dbLocations.map((l) => l.city))].sort()

  const updateField = (field: keyof ShopForm, value: string | Record<string, boolean>) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    setError(null)
  }

  const toggleModule = (moduleId: string) => {
    setForm((prev) => ({
      ...prev,
      modules: { ...prev.modules, [moduleId]: !prev.modules[moduleId] },
    }))
  }

  const selectedPlan = SUBSCRIPTION_PLANS.find((p) => p.name === form.planId)
  const selectedExistingAdmin = existingSuperadmins.find((a) => a.id === form.existingSuperAdminId)

  const validateStep = (): boolean => {
    switch (step) {
      case 0:
        if (!form.name.trim()) { setError('Shop name is required'); return false }
        if (!form.category) { setError('Category is required'); return false }
        return true
      case 1:
        if (!form.city.trim()) { setError('City is required'); return false }
        if (!form.location.trim()) { setError('Location is required'); return false }
        return true
      case 2:
        if (!form.planId) { setError('Please select a subscription plan'); return false }
        return true
      case 3:
        return true
      case 4:
        if (form.adminMode === 'create') {
          if (!form.superAdminFullName.trim()) { setError('Full name is required'); return false }
          if (!form.superAdminUsername.trim()) { setError('Username is required'); return false }
          if (!form.superAdminPassword.trim() || form.superAdminPassword.length < 6) { setError('Password must be at least 6 characters'); return false }
        } else {
          if (!form.existingSuperAdminId) { setError('Please select an existing superadmin'); return false }
        }
        return true
      default:
        return true
    }
  }

  const handleNext = () => {
    if (validateStep()) {
      setStep((s) => Math.min(s + 1, totalSteps - 1))
    }
  }

  const handleBack = () => {
    setStep((s) => Math.max(s - 1, 0))
  }

  const handleSubmit = async () => {
    if (!validateStep()) return

    try {
      setSubmitting(true)
      const enabledModules = Object.entries(form.modules)
        .filter(([, enabled]) => enabled)
        .map(([id]) => id)

      const payload: Record<string, unknown> = {
        name: form.name,
        category: form.category,
        phone: form.phone,
        email: form.email,
        country: form.country,
        city: form.city,
        location: form.location,
        subLocation: form.subLocation,
        planName: form.planId,
        customPrice: Number(form.customPrice) || 0,
        modules: enabledModules,
      }

      if (form.adminMode === 'existing') {
        payload.assignToUserId = form.existingSuperAdminId
      } else {
        payload.superAdminFullName = form.superAdminFullName
        payload.superAdminUsername = form.superAdminUsername
        payload.superAdminPassword = form.superAdminPassword
        payload.superAdminEmail = form.superAdminEmail
        payload.superAdminPhone = form.superAdminPhone
      }

      const response = await fetch('/api/owner/shops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to register shop')
      }

      toast({ title: 'Shop Registered', description: `${form.name} has been successfully registered.` })
      setForm(initialForm)
      setStep(0)
      setOwnerPage('manage-shops')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setSubmitting(false)
    }
  }

  const lightInputClass = 'bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'
  const lightSelectClass = 'bg-gray-50 border border-gray-200 text-gray-900 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'
  const sectionHeaderClass = 'text-sky-700 text-sm font-semibold uppercase tracking-wider flex items-center gap-2 mb-4'

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-3xl mx-auto">
      <div>
        <h1 className="text-gray-900 text-xl font-bold">Register New Shop</h1>
        <p className="text-gray-500 text-sm mt-1">
          {isSubOwner ? 'This shop will be registered under your account' : 'Add a new shop to your management system'}
        </p>
      </div>

      {/* Sub Owner Notice */}
      {isSubOwner && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-sm text-sky-700 flex items-start gap-2">
          <ShieldHalf className="h-5 w-5 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">Sub Owner Mode</p>
            <p className="text-xs text-sky-600 mt-0.5">
              The shop will be automatically assigned to your account. You can optionally create a super admin for this shop in the last step.
            </p>
          </div>
        </div>
      )}

      {/* Step Indicator */}
      <div className="flex items-center gap-1">
        {steps.slice(0, totalSteps).map((s, i) => (
          <div key={i} className="flex items-center gap-1 flex-1">
            <div
              className={`flex items-center justify-center h-9 w-9 rounded-full border-2 transition-all shrink-0 ${
                i < step
                  ? 'border-sky-600 bg-sky-600 text-white'
                  : i === step
                  ? 'border-sky-600 bg-sky-600 text-white'
                  : 'border-gray-300 text-gray-400'
              }`}
            >
              {i < step ? <Check className="h-4 w-4" /> : s.icon}
            </div>
            <span className={`text-xs font-medium hidden sm:inline ${i <= step ? 'text-sky-600 font-medium' : 'text-gray-400'}`}>
              {s.label}
            </span>
            {i < steps.length - 1 && (
              <div className={`flex-1 h-0.5 mx-1 ${i < step ? 'bg-sky-400' : 'bg-gray-200'}`} />
            )}
          </div>
        ))}
      </div>

      {error && (
        <Alert className="bg-red-50 border-red-200 text-red-700">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Step 0: Shop Information */}
      {step === 0 && (
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardHeader>
            <CardTitle className={sectionHeaderClass}>
              <Store className="h-4 w-4" />
              Shop Information
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Shop Name *</Label>
              <Input
                placeholder="e.g. Downtown Electronics"
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                className={lightInputClass}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Category *</Label>
              <Select value={form.category} onValueChange={(v) => updateField('category', v)}>
                <SelectTrigger className={lightSelectClass}>
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent className="bg-white border border-gray-200">
                  {allCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id} className="text-gray-900 focus:text-gray-900 focus:bg-gray-50">
                      {cat.icon} {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Phone</Label>
                <Input
                  placeholder="e.g. +254 712 345678"
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  className={lightInputClass}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Email</Label>
                <Input
                  type="email"
                  placeholder="e.g. shop@example.com"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  className={lightInputClass}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 1: Location */}
      {step === 1 && (
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardHeader>
            <CardTitle className={sectionHeaderClass}>
              <MapPin className="h-4 w-4" />
              Location
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Country</Label>
                {dbCountries.length > 0 ? (
                  <Select value={form.country} onValueChange={(v) => updateField('country', v)}>
                    <SelectTrigger className={lightSelectClass}>
                      <SelectValue placeholder="Select country" />
                    </SelectTrigger>
                    <SelectContent className="bg-white border border-gray-200">
                      {dbCountries.map((c) => (
                        <SelectItem key={c} value={c} className="text-gray-900 focus:text-gray-900 focus:bg-gray-50">{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={form.country}
                    onChange={(e) => updateField('country', e.target.value)}
                    className={lightInputClass}
                  />
                )}
              </div>
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">City *</Label>
                {dbCities.length > 0 ? (
                  <Select value={form.city} onValueChange={(v) => updateField('city', v)}>
                    <SelectTrigger className={lightSelectClass}>
                      <SelectValue placeholder="Select city" />
                    </SelectTrigger>
                    <SelectContent className="bg-white border border-gray-200">
                      {dbCities.map((c) => (
                        <SelectItem key={c} value={c} className="text-gray-900 focus:text-gray-900 focus:bg-gray-50">{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    placeholder="e.g. Nairobi"
                    value={form.city}
                    onChange={(e) => updateField('city', e.target.value)}
                    className={lightInputClass}
                  />
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Location *</Label>
                <Input
                  placeholder="e.g. CBD"
                  value={form.location}
                  onChange={(e) => updateField('location', e.target.value)}
                  className={lightInputClass}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Sub-location</Label>
                <Input
                  placeholder="e.g. Moi Avenue"
                  value={form.subLocation}
                  onChange={(e) => updateField('subLocation', e.target.value)}
                  className={lightInputClass}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Subscription */}
      {step === 2 && (
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardHeader>
            <CardTitle className={sectionHeaderClass}>
              <CreditCard className="h-4 w-4" />
              Subscription
            </CardTitle>
            <CardDescription className="text-gray-500">Select a plan duration and optionally set a custom price</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Select Plan *</Label>
              <Select value={form.planId} onValueChange={(v) => updateField('planId', v)}>
                <SelectTrigger className={lightSelectClass}>
                  <SelectValue placeholder="Choose a subscription plan" />
                </SelectTrigger>
                <SelectContent className="bg-white border border-gray-200">
                  {SUBSCRIPTION_PLANS.map((plan) => (
                    <SelectItem key={plan.name} value={plan.name} className="text-gray-900 focus:text-gray-900 focus:bg-gray-50">
                      {plan.name} ({plan.durationDays} days)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedPlan && (
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-medium text-sky-700">{selectedPlan.name}</span>
                  <span className="text-sm text-sky-700">{selectedPlan.durationDays} days</span>
                </div>
                <Separator className="bg-gray-200" />
                <div className="flex justify-between text-sm text-gray-600">
                  <span>Duration</span>
                  <span>{selectedPlan.durationDays} days</span>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-emerald-600" />
                Price to Charge Client
              </Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="e.g. 1500 (optional)"
                value={form.customPrice}
                onChange={(e) => updateField('customPrice', e.target.value)}
                className={`${lightInputClass} text-lg font-semibold`}
              />
              <p className="text-xs text-gray-500">Enter the amount you want to charge this specific client. Leave empty or 0 if no custom price. You can set different prices for each shop.</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Modules Access */}
      {step === 3 && (
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardHeader>
            <CardTitle className={sectionHeaderClass}>
              <LayoutGrid className="h-4 w-4" />
              Modules Access
            </CardTitle>
            <CardDescription className="text-gray-500">Toggle which modules this shop can access</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SHOP_MODULES.map((mod) => (
                <div
                  key={mod.id}
                  className={`p-3 rounded-xl border transition-all duration-300 ${
                    form.modules[mod.id]
                      ? 'bg-sky-50 border-sky-200'
                      : 'bg-gray-50 border-gray-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex-1 mr-3">
                      <p className={`text-sm font-medium ${form.modules[mod.id] ? 'text-sky-700' : 'text-gray-600'}`}>
                        {mod.name}
                      </p>
                      <p className="text-[11px] text-gray-500 mt-0.5">{mod.description}</p>
                    </div>
                    <Switch
                      checked={form.modules[mod.id] || false}
                      onCheckedChange={() => toggleModule(mod.id)}
                      className="data-[state=checked]:bg-sky-600 data-[state=unchecked]:bg-gray-300"
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4: Super Admin */}
      {step === 4 && (
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardHeader>
            <CardTitle className={sectionHeaderClass}>
              <UserCog className="h-4 w-4" />
              Shop Administrator
            </CardTitle>
            <CardDescription className="text-gray-500">
              Choose how to assign the super admin for this shop
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Radio Toggle: Create New vs Add to Existing */}
            <RadioGroup
              value={form.adminMode}
              onValueChange={(v) => {
                setForm((prev) => ({ ...prev, adminMode: v as 'create' | 'existing', existingSuperAdminId: '' }))
                setError(null)
              }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              {/* Option A: Create New Super Admin */}
              <label
                htmlFor="admin-create"
                className={`relative flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all duration-300 ${
                  form.adminMode === 'create'
                    ? 'border-sky-500 bg-sky-50'
                    : 'border-gray-200 hover:border-sky-300'
                }`}
              >
                <RadioGroupItem value="create" id="admin-create" className="sr-only" />
                <div className={`flex items-center justify-center h-10 w-10 rounded-lg shrink-0 transition-colors ${
                  form.adminMode === 'create' ? 'bg-sky-100 text-sky-600' : 'bg-gray-100 text-gray-500'
                }`}>
                  <UserPlus className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-medium ${form.adminMode === 'create' ? 'text-sky-700' : 'text-gray-700'}`}>
                      Create New
                    </span>
                    {form.adminMode === 'create' && (
                      <Badge className="bg-sky-100 text-sky-700 border-sky-200 text-[10px] px-1.5 py-0">
                        Selected
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">Create a brand new super admin account</p>
                </div>
                <div className={`mt-1 h-4 w-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                  form.adminMode === 'create' ? 'border-sky-500' : 'border-gray-200'
                }`}>
                  {form.adminMode === 'create' && <div className="h-2 w-2 rounded-full bg-sky-600" />}
                </div>
              </label>

              {/* Option B: Add to Existing Super Admin */}
              <label
                htmlFor="admin-existing"
                className={`relative flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all duration-300 ${
                  form.adminMode === 'existing'
                    ? 'border-emerald-500 bg-emerald-50'
                    : 'border-gray-200 hover:border-sky-300'
                }`}
              >
                <RadioGroupItem value="existing" id="admin-existing" className="sr-only" />
                <div className={`flex items-center justify-center h-10 w-10 rounded-lg shrink-0 transition-colors ${
                  form.adminMode === 'existing' ? 'bg-emerald-100 text-emerald-600' : 'bg-gray-100 text-gray-500'
                }`}>
                  <Users className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-medium ${form.adminMode === 'existing' ? 'text-emerald-700' : 'text-gray-700'}`}>
                      Add to Existing
                    </span>
                    {form.adminMode === 'existing' && (
                      <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 text-[10px] px-1.5 py-0">
                        Selected
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">Assign this shop to an existing superadmin</p>
                </div>
                <div className={`mt-1 h-4 w-4 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                  form.adminMode === 'existing' ? 'border-emerald-500' : 'border-gray-200'
                }`}>
                  {form.adminMode === 'existing' && <div className="h-2 w-2 rounded-full bg-emerald-600" />}
                </div>
              </label>
            </RadioGroup>

            <Separator className="bg-gray-200" />

            {/* Option A: Create New Super Admin Form */}
            {form.adminMode === 'create' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-gray-700 text-sm font-medium">Full Name *</Label>
                    <Input
                      placeholder="e.g. John Doe"
                      value={form.superAdminFullName}
                      onChange={(e) => updateField('superAdminFullName', e.target.value)}
                      className={lightInputClass}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 text-sm font-medium">Username *</Label>
                    <Input
                      placeholder="e.g. johndoe"
                      value={form.superAdminUsername}
                      onChange={(e) => updateField('superAdminUsername', e.target.value)}
                      className={lightInputClass}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-gray-700 text-sm font-medium">Password *</Label>
                  <Input
                    type="password"
                    placeholder="Minimum 6 characters"
                    value={form.superAdminPassword}
                    onChange={(e) => updateField('superAdminPassword', e.target.value)}
                    className={lightInputClass}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-gray-700 text-sm font-medium">Email</Label>
                    <Input
                      type="email"
                      placeholder="e.g. admin@shop.com"
                      value={form.superAdminEmail}
                      onChange={(e) => updateField('superAdminEmail', e.target.value)}
                      className={lightInputClass}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 text-sm font-medium">Phone</Label>
                    <Input
                      placeholder="e.g. +254 712 345678"
                      value={form.superAdminPhone}
                      onChange={(e) => updateField('superAdminPhone', e.target.value)}
                      className={lightInputClass}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Option B: Select Existing Super Admin */}
            {form.adminMode === 'existing' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-gray-700 text-sm font-medium">Select Super Admin *</Label>
                  {loadingSuperadmins ? (
                    <div className="flex items-center gap-2 p-3 rounded-lg bg-gray-50 border border-gray-200">
                      <Loader2 className="h-4 w-4 text-sky-600 animate-spin" />
                      <span className="text-sm text-gray-600">Loading superadmins...</span>
                    </div>
                  ) : existingSuperadmins.length === 0 ? (
                    <div className="p-4 rounded-lg bg-gray-50 border border-gray-200">
                      <div className="flex items-center gap-2 text-gray-600">
                        <Users className="h-4 w-4" />
                        <span className="text-sm">No existing superadmins found in the system.</span>
                      </div>
                      <p className="text-xs text-gray-400 mt-1">You&apos;ll need to create a new superadmin instead.</p>
                    </div>
                  ) : (
                    <Select
                      value={form.existingSuperAdminId}
                      onValueChange={(v) => updateField('existingSuperAdminId', v)}
                    >
                      <SelectTrigger className={lightSelectClass}>
                        <SelectValue placeholder="Choose a superadmin..." />
                      </SelectTrigger>
                      <SelectContent className="bg-white border border-gray-200 max-h-64">
                        {existingSuperadmins.map((admin) => (
                          <SelectItem key={admin.id} value={admin.id} className="text-gray-900 focus:text-gray-900 focus:bg-gray-50">
                            <div className="flex items-center justify-between gap-4 w-full">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-medium">{admin.fullName}</span>
                                <span className="text-gray-500 text-xs">@{admin.username}</span>
                              </div>
                              <span className="text-xs text-gray-500 shrink-0">{admin.shopCount} shop{admin.shopCount !== 1 ? 's' : ''}</span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* Selected admin info card */}
                {selectedExistingAdmin && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center justify-center h-10 w-10 rounded-full bg-emerald-100 text-emerald-700 font-bold text-sm">
                        {selectedExistingAdmin.fullName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-emerald-700">{selectedExistingAdmin.fullName}</p>
                        <p className="text-xs text-gray-500">@{selectedExistingAdmin.username}</p>
                      </div>
                      <Badge className="ml-auto bg-emerald-100 text-emerald-700 border-emerald-200 text-xs">
                        {selectedExistingAdmin.shopCount} shop{selectedExistingAdmin.shopCount !== 1 ? 's' : ''}
                      </Badge>
                    </div>
                    <div className="bg-white rounded-md p-3 border border-gray-200">
                      <div className="flex items-start gap-2">
                        <Users className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <p className="text-xs text-gray-600 leading-relaxed">
                          This shop will be added to <span className="text-emerald-700 font-medium">{selectedExistingAdmin.fullName}</span>&apos;s account.
                          They&apos;ll be able to manage it from their shop switcher.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Navigation Buttons */}
      <div className="flex justify-between">
        <Button
          variant="outline"
          onClick={handleBack}
          disabled={step === 0}
          className="bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200 rounded-lg"
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          Back
        </Button>

        {step < totalSteps - 1 ? (
          <Button
            onClick={handleNext}
            className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-4 py-2.5 font-medium shadow-sm"
          >
            Next
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        ) : (
          <Button
            onClick={handleSubmit}
            disabled={submitting}
            className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-semibold shadow-sm"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Registering...
              </>
            ) : (
              <>
                <Zap className="h-4 w-4 mr-2" />
                Register Shop
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  )
}
