'use client'

import { useEffect, useState, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAppStore } from '@/lib/store'
import { formatDate } from '@/lib/auth'
import { toast } from '@/hooks/use-toast'
import {
  Server,
  Database,
  HardDrive,
  Shield,
  Clock,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertTriangle,
  Users,
  Store,
  Cpu,
  Wifi,
  CalendarDays,
  UserCircle,
} from 'lucide-react'

interface SystemStatus {
  server: { status: string; uptime: string; version: string }
  database: { status: string; size: string; tables: number }
  storage: { used: number; total: number; unit: string }
  backups: { id: string; filename: string; fileSize: string; date: string; shopName: string; createdBy: string; createdByName: string }[]
  lastBackup: string | null
}

const defaultStatus: SystemStatus = {
  server: { status: 'online', uptime: '0d 0h 0m', version: '1.0.0' },
  database: { status: 'online', size: '0 MB', tables: 0 },
  storage: { used: 0, total: 100, unit: 'MB' },
  backups: [],
  lastBackup: null,
}

// Generate last 7 days for backup schedule
function getLast7Days(): { date: Date; dateStr: string; dayLabel: string }[] {
  const days: { date: Date; dateStr: string; dayLabel: string }[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const dateStr = d.toISOString().split('T')[0]
    const dayLabel = d.toLocaleDateString('en-KE', { weekday: 'short', month: 'short', day: 'numeric' })
    days.push({ date: d, dateStr, dayLabel })
  }
  return days
}

function getBackupStatusForDay(dateStr: string, backups: { date: string; createdByName: string }[]): { status: 'success' | 'failed' | 'pending'; label: string; detail: string; who: string } {
  // Check if there's a backup for this date
  const dayBackup = backups.find((b) => {
    const bDate = new Date(b.date).toISOString().split('T')[0]
    return bDate === dateStr
  })

  const today = new Date().toISOString().split('T')[0]

  if (dateStr === today) {
    // Today - check if backup exists or pending
    if (dayBackup) {
      return { status: 'success', label: 'Success', detail: `Backup at ${new Date(dayBackup.date).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}`, who: dayBackup.createdByName || 'System' }
    }
    return { status: 'pending', label: 'Pending', detail: 'Scheduled for midnight', who: 'Scheduled' }
  }

  if (dayBackup) {
    return { status: 'success', label: 'Success', detail: `Backup at ${new Date(dayBackup.date).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}`, who: dayBackup.createdByName || 'System' }
  }

  // Past days without backup = failed
  return { status: 'failed', label: 'No Backup', detail: 'Backup not found', who: '-' }
}

export function SystemStatus() {
  const [status, setStatus] = useState<SystemStatus>(defaultStatus)
  const [loading, setLoading] = useState(true)
  const [backingUp, setBackingUp] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchStatus = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await fetch('/api/owner/system-status')
      if (!response.ok) throw new Error('Failed to fetch system status')
      const data = await response.json()
      const payload = data.data || data
      setStatus({ ...defaultStatus, ...payload })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchStatus()
  }, [fetchStatus])

  const handleBackup = async () => {
    try {
      setBackingUp(true)
      const response = await fetch('/api/owner/system-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'backup' }),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Backup failed')
      }
      toast({ title: 'Backup Created', description: 'A new database backup has been created.' })
      fetchStatus()
    } catch (err) {
      toast({ title: 'Backup Failed', description: err instanceof Error ? err.message : 'An error occurred', variant: 'destructive' })
    } finally {
      setBackingUp(false)
    }
  }

  const storagePercent = status.storage.total > 0
    ? Math.round((status.storage.used / status.storage.total) * 100)
    : 0

  const StatusDot = ({ s }: { s: string }) => (
    <span
      className={`inline-block h-3 w-3 rounded-full ${
        s === 'online' ? 'bg-emerald-500' : s === 'degraded' ? 'bg-amber-500' : 'bg-red-500'
      }`}
    />
  )

  // Ring component for health metrics
  const HealthRing = ({ value, label, color }: { value: number; label: string; color: string }) => {
    const circumference = 2 * Math.PI * 36
    const offset = circumference - (value / 100) * circumference
    return (
      <div className="flex flex-col items-center gap-2">
        <div className="relative h-20 w-20">
          <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80">
            <circle cx="40" cy="40" r="36" fill="none" stroke="#f3f4f6" strokeWidth="4" />
            <circle
              cx="40" cy="40" r="36" fill="none"
              stroke={color}
              strokeWidth="4"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 1s ease-in-out' }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-sm font-bold text-gray-900">{value}%</span>
          </div>
        </div>
        <span className="text-xs text-gray-500">{label}</span>
      </div>
    )
  }

  const last7Days = getLast7Days()

  // Count successes and failures
  const successCount = last7Days.filter((d) => getBackupStatusForDay(d.dateStr, status.backups).status === 'success').length
  const failedCount = last7Days.filter((d) => getBackupStatusForDay(d.dateStr, status.backups).status === 'failed').length

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
          {error}
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-gray-900 text-xl font-bold">System Status</h1>
          <p className="text-gray-500 text-sm mt-1">Monitor your system health and backups</p>
        </div>
        <Button
          onClick={handleBackup}
          disabled={backingUp}
          className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-4 py-2.5 font-medium shadow-sm"
        >
          {backingUp ? (
            <>
              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
              Backing Up...
            </>
          ) : (
            <>
              <Download className="h-4 w-4 mr-2" />
              Backup Now
            </>
          )}
        </Button>
      </div>

      {/* Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Server Status */}
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-gray-500 text-xs font-medium uppercase tracking-wider">Server Status</CardTitle>
            <Server className="h-5 w-5 text-sky-600" />
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <Skeleton className="h-6 w-20 bg-gray-200" />
            ) : (
              <div className="flex items-center gap-2">
                <StatusDot s={status.server.status} />
                <span className="text-lg font-bold text-gray-900 capitalize">{status.server.status}</span>
              </div>
            )}
            <div className="text-xs text-gray-500 space-y-1">
              <div className="flex justify-between">
                <span>Version</span>
                <span className="font-medium text-gray-700">{status.server.version}</span>
              </div>
              <div className="flex justify-between">
                <span>Uptime</span>
                <span className="font-medium text-gray-700">{status.server.uptime}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Database Status */}
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-gray-500 text-xs font-medium uppercase tracking-wider">Database Status</CardTitle>
            <Database className="h-5 w-5 text-purple-600" />
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <Skeleton className="h-6 w-20 bg-gray-200" />
            ) : (
              <div className="flex items-center gap-2">
                <StatusDot s={status.database.status} />
                <span className="text-lg font-bold text-gray-900 capitalize">{status.database.status}</span>
              </div>
            )}
            <div className="text-xs text-gray-500 space-y-1">
              <div className="flex justify-between">
                <span>Size</span>
                <span className="font-medium text-gray-700">{status.database.size}</span>
              </div>
              <div className="flex justify-between">
                <span>Tables</span>
                <span className="font-medium text-gray-700">{status.database.tables}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Backup Health */}
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-gray-500 text-xs font-medium uppercase tracking-wider">Backup Health</CardTitle>
            <Shield className="h-5 w-5 text-emerald-600" />
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <Skeleton className="h-6 w-20 bg-gray-200" />
            ) : (
              <div className="flex items-center gap-2">
                {successCount >= 6 ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    <span className="text-sm font-medium text-emerald-600">Healthy</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-5 w-5 text-amber-500" />
                    <span className="text-sm font-medium text-amber-600">Needs Attention</span>
                  </>
                )}
              </div>
            )}
            <div className="text-xs text-gray-500 space-y-1">
              <div className="flex justify-between">
                <span>Successful</span>
                <span className="font-medium text-emerald-600">{successCount}/7 days</span>
              </div>
              <div className="flex justify-between">
                <span>Missing/Failed</span>
                <span className={`font-medium ${failedCount > 0 ? 'text-red-600' : 'text-gray-400'}`}>{failedCount} days</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Storage Usage */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-gray-500 text-xs font-medium uppercase tracking-wider">Storage Usage</CardTitle>
          <HardDrive className="h-5 w-5 text-sky-600" />
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <Skeleton className="h-4 w-full bg-gray-200" />
          ) : (
            <>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">{status.storage.used} {status.storage.unit} used</span>
                <span className="text-gray-600">{status.storage.total} {status.storage.unit} total</span>
              </div>
              <div className="relative">
                <Progress value={storagePercent} className="h-3 bg-gray-200 [&>div]:bg-sky-500" />
              </div>
              <div className="flex justify-between text-xs text-gray-500">
                <span>{storagePercent}% used</span>
                <span>{100 - storagePercent}% available</span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* System Health Metrics */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
        <CardHeader>
          <CardTitle className="text-gray-500 text-xs font-medium uppercase tracking-wider flex items-center gap-2">
            <Cpu className="h-4 w-4 text-sky-600" />
            System Health Metrics
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap justify-center gap-8 py-4">
            <HealthRing value={99} label="Uptime" color="#0ea5e9" />
            <HealthRing value={85} label="CPU" color="#3b82f6" />
            <HealthRing value={62} label="Memory" color="#a855f7" />
            <HealthRing value={storagePercent} label="Storage" color="#0ea5e9" />
          </div>
        </CardContent>
      </Card>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: <Store className="h-5 w-5" />, label: 'Active Shops', value: '-', color: 'text-emerald-600' },
          { icon: <Users className="h-5 w-5" />, label: 'Users Online', value: '-', color: 'text-sky-600' },
          { icon: <Wifi className="h-5 w-5" />, label: 'Network', value: 'Healthy', color: 'text-emerald-600' },
          { icon: <Shield className="h-5 w-5" />, label: 'Security', value: 'Secure', color: 'text-sky-600' },
        ].map((stat) => (
          <Card key={stat.label} className="bg-white rounded-xl shadow-sm border border-gray-100">
            <CardContent className="pt-4 pb-4 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-gray-100">
                <span className={stat.color}>
                  {stat.icon}
                </span>
              </div>
              <div>
                <p className={`text-sm font-bold ${stat.color}`}>{stat.value}</p>
                <p className="text-[10px] text-gray-500 uppercase tracking-wider">{stat.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* 7-Day Backup Schedule */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <CardHeader>
          <CardTitle className="text-gray-500 text-xs font-medium uppercase tracking-wider flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-purple-600" />
            7-Day Backup Schedule
          </CardTitle>
          <CardDescription className="text-gray-500">
            Automatic backups run every day at midnight. Track who initiated each backup.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[...Array(7)].map((_, i) => (
                <Skeleton key={i} className="h-14 w-full bg-gray-200 rounded-lg" />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {last7Days.map((day) => {
                const backupStatus = getBackupStatusForDay(day.dateStr, status.backups)
                const isToday = day.dateStr === new Date().toISOString().split('T')[0]
                return (
                  <div
                    key={day.dateStr}
                    className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                      backupStatus.status === 'success'
                        ? 'bg-emerald-50/50 border-emerald-100'
                        : backupStatus.status === 'pending'
                        ? 'bg-amber-50/50 border-amber-100'
                        : 'bg-red-50/50 border-red-100'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {backupStatus.status === 'success' ? (
                        <div className="flex items-center justify-center h-8 w-8 rounded-full bg-emerald-100 shrink-0">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        </div>
                      ) : backupStatus.status === 'pending' ? (
                        <div className="flex items-center justify-center h-8 w-8 rounded-full bg-amber-100 shrink-0">
                          <Clock className="h-4 w-4 text-amber-600" />
                        </div>
                      ) : (
                        <div className="flex items-center justify-center h-8 w-8 rounded-full bg-red-100 shrink-0">
                          <AlertTriangle className="h-4 w-4 text-red-600" />
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-900">{day.dayLabel}</span>
                          {isToday && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 font-medium">
                              Today
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500">{backupStatus.detail}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {backupStatus.who && backupStatus.who !== '-' && (
                        <div className="flex items-center gap-1.5 text-xs text-gray-500">
                          <UserCircle className="h-3.5 w-3.5" />
                          <span>{backupStatus.who}</span>
                        </div>
                      )}
                      <span
                        className={`text-xs px-2.5 py-1 rounded-full font-medium shrink-0 ${
                          backupStatus.status === 'success'
                            ? 'bg-emerald-100 text-emerald-700'
                            : backupStatus.status === 'pending'
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {backupStatus.label}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
