'use client'

import { useEffect, useState, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { EmojiPicker } from '@/components/ui/emoji-picker'
import { useAppStore } from '@/lib/store'
import { toast } from '@/hooks/use-toast'
import {
  Plus,
  Edit,
  Trash2,
  Tag,
  MapPin,
  Search,
  X,
  ChevronDown,
  Check,
} from 'lucide-react'

// ─── Types ───
interface ShopCategory {
  id: string
  name: string
  icon: string
  sortOrder: number
  createdAt: string
}

interface Location {
  id: string
  country: string
  city: string
  sortOrder: number
  createdAt: string
}

// ─── Combobox for City/Country ───
function LocationCombobox({
  label,
  value,
  onChange,
  options,
  placeholder,
  allowCustom,
}: {
  label: string
  value: string
  onChange: (val: string) => void
  options: string[]
  placeholder: string
  allowCustom?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const filtered = search.trim()
    ? options.filter((o) => o.toLowerCase().includes(search.toLowerCase()))
    : options

  const showCustom = allowCustom && search.trim() && !options.includes(search.trim())

  return (
    <div className="flex-1 space-y-1.5">
      <Label className="text-xs font-medium text-gray-600">{label}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="w-full justify-between bg-gray-50 border border-gray-200 text-gray-900 hover:border-sky-300 hover:bg-sky-50 font-normal h-9"
          >
            <span className={value ? '' : 'text-gray-400'}>
              {value || placeholder}
            </span>
            <ChevronDown className="h-4 w-4 text-gray-400" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0 bg-white border border-gray-200 rounded-xl shadow-lg" align="start">
          <div className="p-2 border-b border-gray-100">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <Input
                placeholder="Search or type new..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 text-sm bg-gray-50 border-gray-200 pl-8"
                autoFocus
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto p-1">
            {filtered.length > 0 ? (
              filtered.map((opt) => (
                <button
                  key={opt}
                  onClick={() => {
                    onChange(opt)
                    setOpen(false)
                    setSearch('')
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center gap-2 ${
                    value === opt
                      ? 'bg-sky-100 text-sky-700 font-medium'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  {value === opt && <Check className="h-3.5 w-3.5 shrink-0" />}
                  {opt}
                </button>
              ))
            ) : !showCustom ? (
              <div className="px-3 py-4 text-center text-sm text-gray-400">
                No results found
              </div>
            ) : null}
            {showCustom && (
              <button
                onClick={() => {
                  onChange(search.trim())
                  setOpen(false)
                  setSearch('')
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-sm text-sky-600 hover:bg-sky-50 font-medium flex items-center gap-2"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                Add &ldquo;{search.trim()}&rdquo;
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

// ─── Shop Categories Tab ───
function ShopCategoriesTab() {
  const [categories, setCategories] = useState<ShopCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [addName, setAddName] = useState('')
  const [addIcon, setAddIcon] = useState('📦')
  const [editItem, setEditItem] = useState<ShopCategory | null>(null)
  const [editName, setEditName] = useState('')
  const [editIcon, setEditIcon] = useState('')
  const [deleteItem, setDeleteItem] = useState<ShopCategory | null>(null)
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)

  const fetchCategories = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/owner/categories')
      if (!res.ok) throw new Error('Failed to fetch')
      const json = await res.json()
      setCategories(json.data || [])
    } catch {
      toast({ title: 'Error', description: 'Failed to load categories', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchCategories() }, [fetchCategories])

  const handleAdd = async () => {
    if (!addName.trim()) return
    try {
      setAdding(true)
      const res = await fetch('/api/owner/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: addName.trim(), icon: addIcon || '📦' }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed')
      }
      toast({ title: 'Category Added', description: `"${addName.trim()}" has been added.` })
      setAddName('')
      setAddIcon('📦')
      fetchCategories()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to add', variant: 'destructive' })
    } finally {
      setAdding(false)
    }
  }

  const handleEdit = (item: ShopCategory) => {
    setEditItem(item)
    setEditName(item.name)
    setEditIcon(item.icon)
  }

  const handleEditSave = async () => {
    if (!editItem || !editName.trim()) return
    try {
      setSaving(true)
      const res = await fetch(`/api/owner/categories/${editItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editName.trim(), icon: editIcon || '📦' }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed')
      }
      toast({ title: 'Category Updated', description: `"${editName.trim()}" has been updated.` })
      setEditItem(null)
      fetchCategories()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to update', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteItem) return
    try {
      const res = await fetch(`/api/owner/categories/${deleteItem.id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed')
      }
      toast({ title: 'Category Deleted', description: `"${deleteItem.name}" has been removed.` })
      setDeleteItem(null)
      fetchCategories()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to delete', variant: 'destructive' })
    }
  }

  const filtered = categories.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase())
  )

  const inputClass = 'bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'

  return (
    <div className="space-y-4">
      {/* Add New Category */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 space-y-1.5">
              <Label className="text-xs font-medium text-gray-600">Category Name</Label>
              <Input
                placeholder="e.g. Pharmacy, Hardware, Electronics..."
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-gray-600">Icon</Label>
              <EmojiPicker value={addIcon} onChange={setAddIcon} />
            </div>
            <Button
              onClick={handleAdd}
              disabled={!addName.trim() || adding}
              className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-5 font-medium shadow-sm shrink-0"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Add
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Search */}
      <div className="relative max-w-xs">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <Input
          placeholder="Search categories..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${inputClass} pl-9`}
        />
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-6">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full bg-gray-100" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            <Tag className="h-8 w-8 mx-auto mb-2 text-gray-300" />
            <p className="text-sm">{search ? 'No categories match your search' : 'No categories added yet'}</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50 hover:bg-gray-50 border-b border-gray-100">
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider w-10">#</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Name</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Icon</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((cat, idx) => (
                <TableRow key={cat.id} className="hover:bg-gray-50 border-b border-gray-100 transition-colors">
                  <TableCell className="text-gray-400 text-sm">{idx + 1}</TableCell>
                  <TableCell className="font-medium text-gray-900">{cat.name}</TableCell>
                  <TableCell className="text-xl">{cat.icon}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleEdit(cat)}
                        className="h-8 w-8 p-0 bg-blue-100 text-blue-700 hover:bg-blue-200 rounded-lg"
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteItem(cat)}
                        className="h-8 w-8 p-0 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}>
        <DialogContent className="sm:max-w-md bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <Edit className="h-5 w-5 text-sky-600" />
              Edit Category
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Category Name</Label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Icon</Label>
              <EmojiPicker value={editIcon} onChange={setEditIcon} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditItem(null)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</Button>
            <Button onClick={handleEditSave} disabled={saving || !editName.trim()} className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg">
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <AlertDialog open={!!deleteItem} onOpenChange={() => setDeleteItem(null)}>
        <AlertDialogContent className="bg-white rounded-xl shadow-xl border border-gray-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-gray-900">Delete Category</AlertDialogTitle>
            <AlertDialogDescription className="text-gray-600">
              Are you sure you want to delete <strong>&ldquo;{deleteItem?.name}&rdquo;</strong>? Shops using this category will not be affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700 text-white rounded-lg">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ─── Locations Tab ───
function LocationsTab() {
  const [locations, setLocations] = useState<Location[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [addCountry, setAddCountry] = useState('Kenya')
  const [addCity, setAddCity] = useState('')
  const [editItem, setEditItem] = useState<Location | null>(null)
  const [editCountry, setEditCountry] = useState('')
  const [editCity, setEditCity] = useState('')
  const [deleteItem, setDeleteItem] = useState<Location | null>(null)
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)

  const fetchLocations = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/owner/locations')
      if (!res.ok) throw new Error('Failed to fetch')
      const json = await res.json()
      setLocations(json.data || [])
    } catch {
      toast({ title: 'Error', description: 'Failed to load locations', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchLocations() }, [fetchLocations])

  const handleAdd = async () => {
    if (!addCity.trim() || !addCountry.trim()) return
    try {
      setAdding(true)
      const res = await fetch('/api/owner/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ country: addCountry.trim(), city: addCity.trim() }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed')
      }
      toast({ title: 'Location Added', description: `"${addCity.trim()}, ${addCountry.trim()}" has been added.` })
      setAddCity('')
      fetchLocations()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to add', variant: 'destructive' })
    } finally {
      setAdding(false)
    }
  }

  const handleEdit = (item: Location) => {
    setEditItem(item)
    setEditCountry(item.country)
    setEditCity(item.city)
  }

  const handleEditSave = async () => {
    if (!editItem || !editCity.trim()) return
    try {
      setSaving(true)
      const res = await fetch(`/api/owner/locations/${editItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ country: editCountry.trim(), city: editCity.trim() }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed')
      }
      toast({ title: 'Location Updated', description: `"${editCity.trim()}, ${editCountry.trim()}" updated.` })
      setEditItem(null)
      fetchLocations()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to update', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteItem) return
    try {
      const res = await fetch(`/api/owner/locations/${deleteItem.id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed')
      }
      toast({ title: 'Location Deleted', description: `"${deleteItem.city}, ${deleteItem.country}" removed.` })
      setDeleteItem(null)
      fetchLocations()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to delete', variant: 'destructive' })
    }
  }

  const filtered = locations.filter((l) =>
    l.country.toLowerCase().includes(search.toLowerCase()) ||
    l.city.toLowerCase().includes(search.toLowerCase())
  )

  // Extract unique countries and cities from existing locations for dropdowns
  const existingCountries = [...new Set(locations.map((l) => l.country))].sort()
  const existingCities = [...new Set(locations.map((l) => l.city))].sort()

  const inputClass = 'bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'

  return (
    <div className="space-y-4">
      {/* Add New Location */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3 items-end">
            <LocationCombobox
              label="Country"
              value={addCountry}
              onChange={setAddCountry}
              options={existingCountries as string[]}
              placeholder="Select country"
              allowCustom
            />
            <LocationCombobox
              label="City *"
              value={addCity}
              onChange={setAddCity}
              options={existingCities as string[]}
              placeholder="Select or add city"
              allowCustom
            />
            <Button
              onClick={handleAdd}
              disabled={!addCity.trim() || !addCountry.trim() || adding}
              className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-5 font-medium shadow-sm shrink-0"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Add
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Search */}
      <div className="relative max-w-xs">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <Input
          placeholder="Search locations..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${inputClass} pl-9`}
        />
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-6">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full bg-gray-100" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            <MapPin className="h-8 w-8 mx-auto mb-2 text-gray-300" />
            <p className="text-sm">{search ? 'No locations match your search' : 'No locations added yet'}</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50 hover:bg-gray-50 border-b border-gray-100">
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider w-10">#</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Country</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">City</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((loc, idx) => (
                <TableRow key={loc.id} className="hover:bg-gray-50 border-b border-gray-100 transition-colors">
                  <TableCell className="text-gray-400 text-sm">{idx + 1}</TableCell>
                  <TableCell className="font-medium text-gray-900">{loc.country}</TableCell>
                  <TableCell className="text-gray-600">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-gray-400" />
                      {loc.city}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleEdit(loc)}
                        className="h-8 w-8 p-0 bg-blue-100 text-blue-700 hover:bg-blue-200 rounded-lg"
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteItem(loc)}
                        className="h-8 w-8 p-0 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}>
        <DialogContent className="sm:max-w-md bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <Edit className="h-5 w-5 text-sky-600" />
              Edit Location
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Country</Label>
              <Input value={editCountry} onChange={(e) => setEditCountry(e.target.value)} className={inputClass} />
            </div>
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">City</Label>
              <Input value={editCity} onChange={(e) => setEditCity(e.target.value)} className={inputClass} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditItem(null)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</Button>
            <Button onClick={handleEditSave} disabled={saving || !editCity.trim()} className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg">
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Dialog */}
      <AlertDialog open={!!deleteItem} onOpenChange={() => setDeleteItem(null)}>
        <AlertDialogContent className="bg-white rounded-xl shadow-xl border border-gray-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-gray-900">Delete Location</AlertDialogTitle>
            <AlertDialogDescription className="text-gray-600">
              Are you sure you want to delete <strong>&ldquo;{deleteItem?.city}, {deleteItem?.country}&rdquo;</strong>? Shops using this location will not be affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700 text-white rounded-lg">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ─── Main Categories Page ───
export function Categories() {
  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Top Bar */}
      <div>
        <h1 className="text-xl font-bold text-gray-900">Categories Management</h1>
        <p className="text-gray-500 text-sm mt-1">
          Manage shop categories and locations. These will appear as dropdown options when registering or editing shops.
        </p>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="categories" className="space-y-4">
        <TabsList className="bg-gray-100 rounded-lg p-1 h-auto">
          <TabsTrigger
            value="categories"
            className="rounded-md data-[state=active]:bg-white data-[state=active]:text-sky-700 data-[state=active]:shadow-sm px-4 py-2 text-sm font-medium text-gray-600 transition-all gap-2"
          >
            <Tag className="h-4 w-4" />
            Shop Categories
          </TabsTrigger>
          <TabsTrigger
            value="locations"
            className="rounded-md data-[state=active]:bg-white data-[state=active]:text-sky-700 data-[state=active]:shadow-sm px-4 py-2 text-sm font-medium text-gray-600 transition-all gap-2"
          >
            <MapPin className="h-4 w-4" />
            Locations
          </TabsTrigger>
        </TabsList>

        <TabsContent value="categories">
          <ShopCategoriesTab />
        </TabsContent>

        <TabsContent value="locations">
          <LocationsTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
