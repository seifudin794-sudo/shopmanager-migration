import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import { Store, FileText, Ruler, Save, RefreshCw, RotateCcw } from 'lucide-react'
import type { ShopDetails } from './types'

interface ShopDetailsFormProps {
  form: ShopDetails
  saving: boolean
  setForm: React.Dispatch<React.SetStateAction<ShopDetails>>
  toggleBool: (field: 'showPhone' | 'showEmail') => void
  handleSaveAll: () => void
  handleResetCounter?: () => void
  resettingCounter?: boolean
}

export function ShopDetailsForm({ form, saving, setForm, toggleBool, handleSaveAll, handleResetCounter, resettingCounter }: ShopDetailsFormProps) {
  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Shop Details Card */}
        <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
          <CardHeader className="pb-4 border-b dark:border-white/10">
            <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
              <Store className="h-4 w-4 text-[#e94560]" />
              Shop Details
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5 space-y-5">
            <div>
              <Label className="dark:text-gray-300">Shop Name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Enter shop name"
                className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>
            <div>
              <Label className="dark:text-gray-300">Location</Label>
              <Input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="Enter shop location"
                className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="dark:text-gray-300">Phone</Label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Phone number"
                  className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
              </div>
              <div>
                <Label className="dark:text-gray-300">Email</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Email address"
                  className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
              </div>
            </div>
            <div>
              <Label className="dark:text-gray-300">Currency</Label>
              <Input
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                placeholder="e.g. KSh, USD"
                className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                Currency symbol used across the system
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Receipt Customization Card */}
        <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
          <CardHeader className="pb-4 border-b dark:border-white/10">
            <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
              <FileText className="h-4 w-4 text-[#e94560]" />
              Receipt Customization
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5 space-y-5">
            {/* Receipt Format */}
            <div>
              <Label className="dark:text-gray-300 text-sm font-medium">Receipt Format</Label>
              <p className="text-xs text-gray-500 dark:text-gray-500 mb-3">
                Choose the paper width for your receipt printer
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, receiptFormat: '58mm' })}
                  className={`flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all cursor-pointer ${
                    form.receiptFormat === '58mm'
                      ? 'border-[#e94560] bg-[#e94560]/5 dark:bg-[#e94560]/10'
                      : 'border-gray-200 hover:border-gray-300 dark:border-white/10 dark:hover:border-white/20'
                  }`}
                >
                  <Ruler
                    className={`h-6 w-6 ${form.receiptFormat === '58mm' ? 'text-[#e94560]' : 'text-gray-400 dark:text-gray-500'}`}
                  />
                  <span
                    className={`text-sm font-semibold ${form.receiptFormat === '58mm' ? 'text-[#e94560]' : 'text-gray-600 dark:text-gray-300'}`}
                  >
                    58mm
                  </span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">Thermal Small</span>
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, receiptFormat: '80mm' })}
                  className={`flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all cursor-pointer ${
                    form.receiptFormat === '80mm'
                      ? 'border-[#e94560] bg-[#e94560]/5 dark:bg-[#e94560]/10'
                      : 'border-gray-200 hover:border-gray-300 dark:border-white/10 dark:hover:border-white/20'
                  }`}
                >
                  <Ruler
                    className={`h-6 w-6 ${form.receiptFormat === '80mm' ? 'text-[#e94560]' : 'text-gray-400 dark:text-gray-500'}`}
                  />
                  <span
                    className={`text-sm font-semibold ${form.receiptFormat === '80mm' ? 'text-[#e94560]' : 'text-gray-600 dark:text-gray-300'}`}
                  >
                    80mm
                  </span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">Standard Wide</span>
                </button>
              </div>
            </div>

            <Separator className="dark:bg-white/10" />

            {/* Receipt Header */}
            <div>
              <Label className="dark:text-gray-300">Receipt Header</Label>
              <Input
                value={form.receiptHeader}
                onChange={(e) => setForm({ ...form, receiptHeader: e.target.value })}
                placeholder="e.g. Shop Name — Branch"
                className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>

            {/* Receipt Footer */}
            <div>
              <Label className="dark:text-gray-300">Receipt Footer</Label>
              <Textarea
                value={form.receiptFooter}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                placeholder="e.g. Return policy, website, social handles"
                rows={2}
                className="mt-1.5 resize-none dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>

            {/* Thank You Message */}
            <div>
              <Label className="dark:text-gray-300">Thank You Message</Label>
              <Textarea
                value={form.receiptMessage}
                onChange={(e) => setForm({ ...form, receiptMessage: e.target.value })}
                placeholder="e.g. Thank you for shopping with us!"
                rows={2}
                className="mt-1.5 resize-none dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>

            <Separator className="dark:bg-white/10" />

            {/* Toggle: Show Phone */}
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label className="dark:text-gray-300 text-sm font-medium">Show Phone Number</Label>
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Display the shop phone number on receipts
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleBool('showPhone')}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e94560] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 ${
                  form.showPhone ? 'bg-[#e94560]' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 ease-in-out ${
                    form.showPhone ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Toggle: Show Email */}
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label className="dark:text-gray-300 text-sm font-medium">Show Email</Label>
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Display the shop email address on receipts
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleBool('showEmail')}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e94560] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 ${
                  form.showEmail ? 'bg-[#e94560]' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 ease-in-out ${
                    form.showEmail ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <Separator className="dark:bg-white/10" />

            {/* Receipt Number Prefix */}
            <div>
              <Label className="dark:text-gray-300 text-sm font-medium">Receipt Number Prefix</Label>
              <p className="text-xs text-gray-500 dark:text-gray-500 mb-2">
                Prefix for receipt numbers (e.g. &quot;RST&quot; → RST-001, RST-002)
              </p>
              <div className="flex items-center gap-3">
                <Input
                  value={form.receiptPrefix}
                  onChange={(e) => setForm({ ...form, receiptPrefix: e.target.value.toUpperCase() })}
                  placeholder="e.g. RST"
                  maxLength={10}
                  className="h-11 w-32 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
                <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <span className="font-mono bg-gray-100 dark:bg-white/5 px-3 py-2 rounded-lg text-gray-700 dark:text-gray-300">
                    {form.receiptPrefix || 'RCP'}-{String(form.receiptCounter + 1).padStart(3, '0')}
                  </span>
                </div>
              </div>
            </div>

            {/* Current Counter + Reset */}
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label className="dark:text-gray-300 text-sm font-medium">Current Counter</Label>
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Next receipt: {form.receiptPrefix || 'RCP'}-{String(form.receiptCounter + 1).padStart(3, '0')}
                </p>
              </div>
              {handleResetCounter && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-xs gap-1.5 text-red-600 border-red-200 hover:bg-red-50 dark:text-red-400 dark:border-red-500/30 dark:hover:bg-red-500/10"
                  onClick={handleResetCounter}
                  disabled={resettingCounter}
                >
                  <RotateCcw className={`h-3.5 w-3.5 ${resettingCounter ? 'animate-spin' : ''}`} />
                  Reset Counter
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Save All Button */}
      <Button
        className="w-full md:w-auto md:min-w-[240px] h-11 bg-gradient-to-r from-[#e94560] to-orange-500 hover:from-[#d63850] hover:to-orange-600 text-white font-semibold rounded-xl shadow-sm"
        onClick={handleSaveAll}
        disabled={saving}
      >
        {saving ? (
          <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
        ) : (
          <Save className="h-4 w-4 mr-2" />
        )}
        {saving ? 'Saving Changes...' : 'Save All Settings'}
      </Button>
    </>
  )
}
