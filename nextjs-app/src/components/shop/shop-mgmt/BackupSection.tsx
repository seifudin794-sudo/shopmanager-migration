import type { BackupEntry, BackupActivity } from './types'
import {
  formatFileSize,
  formatBackupDate,
  formatTimeOnly,
  getDayLabel,
  getLast7Days,
  getBackupForDay,
  getCalendarDayKey,
  getActionBadge,
} from './types'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  HardDrive,
  Clock,
  Database,
  RefreshCw,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  History,
  ArrowDownToLine,
  RotateCcw,
  UserCheck,
  Zap,
} from 'lucide-react'

interface BackupSectionProps {
  // Backup data
  backups: BackupEntry[]
  allBackups: BackupEntry[]
  backupActivities: BackupActivity[]
  selectedBackupDay: string
  selectedBackup: string
  selectedBackupEntry: BackupEntry | null
  calendarDays: Date[]
  activityDays: Date[]
  selectedDayActivities: BackupActivity[]
  selectedActivityDay: string
  // Loading states
  backingUp: boolean
  downloading: boolean
  backupsLoading: boolean
  allBackupsLoading: boolean
  activityLoading: boolean
  // UI toggles
  showActivityDropdown: boolean
  showHistory: boolean
  // Setters/callbacks
  setSelectedBackupDay: (v: string) => void
  setSelectedBackup: (v: string) => void
  setSelectedActivityDay: (v: string) => void
  setShowActivityDropdown: (v: boolean) => void
  setShowHistory: (v: boolean) => void
  setShowRestoreDialog: (v: boolean) => void
  handleBackup: () => void
  handleDownload: (backupId: string, filename: string) => void
  fetchBackups: () => void
  fetchAllBackups: () => void
  fetchBackupActivity: () => void
}

export function BackupSection({
  backups,
  allBackups,
  backupActivities,
  selectedBackupDay,
  selectedBackupEntry,
  calendarDays,
  activityDays,
  selectedDayActivities,
  selectedActivityDay,
  backingUp,
  downloading,
  backupsLoading,
  allBackupsLoading,
  activityLoading,
  showActivityDropdown,
  showHistory,
  setSelectedBackupDay,
  setSelectedBackup,
  setSelectedActivityDay,
  setShowActivityDropdown,
  setShowHistory,
  setShowRestoreDialog,
  handleBackup,
  handleDownload,
  fetchBackups,
  fetchAllBackups,
  fetchBackupActivity,
}: BackupSectionProps) {
  return (
    <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
      <CardHeader className="pb-4 border-b dark:border-white/10">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
            <HardDrive className="h-4 w-4 text-[#e94560]" />
            Database Backup
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchBackupActivity}
            disabled={activityLoading}
            className="dark:bg-white/5 dark:border-white/10 dark:text-white rounded-lg text-xs"
          >
            <History className={`h-3.5 w-3.5 mr-1.5 ${activityLoading ? 'animate-spin' : ''}`} />
            Activity Log
          </Button>
        </div>
      </CardHeader>
      <CardContent className="pt-5 space-y-5">
        {/* Info */}
        <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 dark:bg-blue-500/10 dark:border-blue-500/20">
          <div className="flex gap-2">
            <Zap className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <p className="text-sm text-blue-700 dark:text-blue-300">
              Automatic daily backups run at <strong>midnight</strong>. Each backup contains only your shop's data (no mixing). Backups older than <strong>7 days</strong> are automatically deleted.
            </p>
          </div>
        </div>

        {/* Create Backup + Refresh */}
        <div className="flex flex-wrap gap-3">
          <Button
            onClick={handleBackup}
            disabled={backingUp}
            className="bg-[#e94560] hover:bg-[#d63850] text-white rounded-lg"
          >
            {backingUp ? (
              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Database className="h-4 w-4 mr-2" />
            )}
            {backingUp ? 'Creating Backup...' : 'Create New Backup'}
          </Button>
          <Button
            variant="outline"
            onClick={fetchBackups}
            disabled={backupsLoading}
            className="dark:bg-white/5 dark:border-white/10 dark:text-white rounded-lg"
          >
            <RefreshCw
              className={`h-4 w-4 mr-2 ${backupsLoading ? 'animate-spin' : ''}`}
            />
            Refresh
          </Button>
        </div>

        {/* Day selector + restore + download */}
        {backupsLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Day Selector Dropdown — Last 7 Calendar Days */}
            <div>
              <Label className="dark:text-gray-300 text-sm font-medium flex items-center gap-1.5 mb-2">
                <CalendarDays className="h-3.5 w-3.5" />
                Select Backup Day
              </Label>
              <Select
                value={selectedBackupDay}
                onValueChange={(val) => {
                  setSelectedBackupDay(val)
                  const day = calendarDays.find((d) => getCalendarDayKey(d) === val)
                  if (day) {
                    const backup = getBackupForDay(day, backups)
                    setSelectedBackup(backup?.id || '')
                  }
                }}
              >
                <SelectTrigger className="h-11 dark:bg-white/5 dark:border-white/10 dark:text-white">
                  <SelectValue placeholder="Select a day" />
                </SelectTrigger>
                <SelectContent>
                  {calendarDays.map((day) => {
                    const dayBackup = getBackupForDay(day, backups)
                    const dayKey = getCalendarDayKey(day)
                    return (
                      <SelectItem key={dayKey} value={dayKey}>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{getDayLabel(day.toISOString())}</span>
                          {dayBackup ? (
                            <span className="text-xs text-emerald-500">● Backup Available</span>
                          ) : (
                            <span className="text-xs text-gray-400">○ No Backup</span>
                          )}
                        </div>
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Selected Day — Backup Details or No Backup */}
            {selectedBackupEntry ? (
              <div className="rounded-lg border border-gray-200 dark:border-white/10 p-4 space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  {selectedBackupEntry.type === 'auto' ? (
                    <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100 text-[10px] px-1.5 py-0 h-5 gap-1 border-0 dark:bg-blue-500/20 dark:text-blue-300">
                      <Zap className="h-3 w-3" /> Auto
                    </Badge>
                  ) : (
                    <Badge className="bg-gray-100 text-gray-600 hover:bg-gray-100 text-[10px] px-1.5 py-0 h-5 gap-1 border-0 dark:bg-white/10 dark:text-gray-300">
                      Manual
                    </Badge>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-500 mb-0.5">Size</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">{formatFileSize(selectedBackupEntry.fileSize)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-500 mb-0.5">Date</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">{formatBackupDate(selectedBackupEntry.date)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-500 mb-0.5">Created By</p>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">{selectedBackupEntry.createdByName || 'System'}</p>
                  </div>
                </div>

                {/* Stats summary for manual backups */}
                {selectedBackupEntry.stats && (
                  <div className="grid grid-cols-4 gap-2">
                    <div className="rounded-md bg-gray-50 dark:bg-white/5 p-2 text-center">
                      <p className="text-lg font-semibold text-gray-900 dark:text-white">{selectedBackupEntry.stats.totalSales}</p>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400">Sales</p>
                    </div>
                    <div className="rounded-md bg-gray-50 dark:bg-white/5 p-2 text-center">
                      <p className="text-lg font-semibold text-gray-900 dark:text-white">{selectedBackupEntry.stats.totalStock}</p>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400">Stock</p>
                    </div>
                    <div className="rounded-md bg-gray-50 dark:bg-white/5 p-2 text-center">
                      <p className="text-lg font-semibold text-gray-900 dark:text-white">{selectedBackupEntry.stats.totalCreditSales}</p>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400">Credits</p>
                    </div>
                    <div className="rounded-md bg-gray-50 dark:bg-white/5 p-2 text-center">
                      <p className="text-lg font-semibold text-gray-900 dark:text-white">{selectedBackupEntry.stats.totalRecords}</p>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400">Total</p>
                    </div>
                  </div>
                )}

                {/* Action buttons: Download + Restore */}
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="outline"
                    className="flex-1 min-w-[140px] dark:bg-white/5 dark:border-white/10 dark:text-white rounded-lg"
                    onClick={() => handleDownload(selectedBackupEntry.id, selectedBackupEntry.filename)}
                    disabled={downloading}
                  >
                    <ArrowDownToLine className={`h-4 w-4 mr-2 ${downloading ? 'animate-bounce' : ''}`} />
                    {downloading ? 'Downloading...' : 'Download to Computer'}
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 min-w-[140px] text-red-600 border-red-200 hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10 dark:text-red-400 rounded-lg"
                    onClick={() => setShowRestoreDialog(true)}
                  >
                    <RotateCcw className="h-4 w-4 mr-2" />
                    Restore This Backup
                  </Button>
                </div>
              </div>
            ) : selectedBackupDay ? (
              <div className="rounded-lg border border-dashed border-gray-300 dark:border-white/10 p-6 text-center">
                <Database className="h-8 w-8 mx-auto text-gray-300 dark:text-gray-600 mb-2" />
                <p className="text-sm font-medium text-gray-500 dark:text-gray-400">No backup available for this day</p>
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                  Select another day or create a new backup
                </p>
              </div>
            ) : null}

            {/* ═══════════════════════════════════════════
                BACKUP ACTIVITY HISTORY — Last 7 Days Dropdown
                Shows WHO created, downloaded, or restored backups
            ═══════════════════════════════════════════ */}
            <div>
              <button
                type="button"
                onClick={() => {
                  if (!showActivityDropdown) fetchBackupActivity()
                  setShowActivityDropdown(!showActivityDropdown)
                }}
                className="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-[#e94560] dark:hover:text-[#e94560] transition-colors"
              >
                {showActivityDropdown ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
                <UserCheck className="h-4 w-4" />
                Backup Activity History (Last 7 Days)
                {backupActivities.length > 0 && (
                  <Badge variant="secondary" className="text-xs px-1.5 py-0 h-5">
                    {backupActivities.length}
                  </Badge>
                )}
              </button>

              {showActivityDropdown && (
                <div className="mt-3 space-y-3">
                  {activityLoading ? (
                    <div className="space-y-2">
                      <Skeleton className="h-10 w-full rounded-lg" />
                      <Skeleton className="h-16 w-full rounded-lg" />
                      <Skeleton className="h-16 w-full rounded-lg" />
                    </div>
                  ) : backupActivities.length === 0 ? (
                    <div className="rounded-lg border border-gray-200 dark:border-white/10 p-6 text-center">
                      <History className="h-8 w-8 mx-auto text-gray-300 dark:text-gray-600 mb-2" />
                      <p className="text-sm font-medium text-gray-500 dark:text-gray-400">No activity recorded yet</p>
                      <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                        Activity will appear here when backups are created, downloaded, or restored
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Day filter dropdown for activity */}
                      <Select
                        value={selectedActivityDay}
                        onValueChange={setSelectedActivityDay}
                      >
                        <SelectTrigger className="h-10 dark:bg-white/5 dark:border-white/10 dark:text-white text-sm">
                          <SelectValue placeholder="Filter by day" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">
                            <span className="font-medium">All Days (Last 7)</span>
                          </SelectItem>
                          {activityDays.map((day) => {
                            const dayKey = getCalendarDayKey(day)
                            const dayCount = backupActivities.filter(
                              (a) => getCalendarDayKey(new Date(a.date)) === dayKey
                            ).length
                            return (
                              <SelectItem key={dayKey} value={dayKey}>
                                <div className="flex items-center gap-2">
                                  <span className="font-medium">{getDayLabel(day.toISOString())}</span>
                                  <span className="text-xs text-gray-500">({dayCount} {dayCount === 1 ? 'action' : 'actions'})</span>
                                </div>
                              </SelectItem>
                            )
                          })}
                        </SelectContent>
                      </Select>

                      {/* Activity list */}
                      <div className="rounded-lg border border-gray-200 dark:border-white/10 overflow-hidden">
                        <div className="max-h-80 overflow-y-auto custom-scrollbar">
                          {selectedDayActivities.length === 0 ? (
                            <div className="p-4 text-center">
                              <p className="text-sm text-gray-500 dark:text-gray-400">
                                No activity for this day
                              </p>
                            </div>
                          ) : (
                            <Table>
                              <TableHeader>
                                <TableRow className="bg-gray-50/80 hover:bg-gray-50/80">
                                  <TableHead className="text-xs font-semibold text-gray-700 w-[100px]">Action</TableHead>
                                  <TableHead className="text-xs font-semibold text-gray-700">Who</TableHead>
                                  <TableHead className="text-xs font-semibold text-gray-700">Details</TableHead>
                                  <TableHead className="text-xs font-semibold text-gray-700 w-[100px]">Time</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {selectedDayActivities.map((act) => {
                                  const badge = getActionBadge(act.action)
                                  const BadgeIcon = badge.icon
                                  return (
                                    <TableRow key={act.id} className="group">
                                      <TableCell className="text-xs py-2.5">
                                        <Badge className={`${badge.color} text-[10px] px-1.5 py-0 h-5 gap-1 border-0`}>
                                          <BadgeIcon className="h-3 w-3" />
                                          {badge.label}
                                        </Badge>
                                      </TableCell>
                                      <TableCell className="text-xs dark:text-white">
                                        <div className="flex items-center gap-1.5">
                                          <div className="flex items-center justify-center h-6 w-6 rounded-full bg-[#e94560]/10 shrink-0">
                                            <UserCheck className="h-3 w-3 text-[#e94560]" />
                                          </div>
                                          <span className="font-medium text-gray-900 dark:text-white">
                                            {act.performedByName || 'Unknown'}
                                          </span>
                                        </div>
                                      </TableCell>
                                      <TableCell className="text-xs text-gray-600 dark:text-gray-300">
                                        <div className="truncate max-w-[250px]">
                                          <p className="truncate">{act.filename || '—'}</p>
                                          {act.fileSize && (
                                            <p className="text-gray-400 dark:text-gray-500">{formatFileSize(act.fileSize)}</p>
                                          )}
                                        </div>
                                      </TableCell>
                                      <TableCell className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                                        {formatTimeOnly(act.date)}
                                      </TableCell>
                                    </TableRow>
                                  )
                                })}
                              </TableBody>
                            </Table>
                          )}
                        </div>
                      </div>

                      {/* Summary stats */}
                      <div className="flex flex-wrap gap-4 text-xs text-gray-500 dark:text-gray-400 pt-1">
                        <div className="flex items-center gap-1.5">
                          <div className="h-2 w-2 rounded-full bg-emerald-500" />
                          <span>
                            {backupActivities.filter((a) => a.action === 'create').length} Created
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="h-2 w-2 rounded-full bg-blue-500" />
                          <span>
                            {backupActivities.filter((a) => a.action === 'download').length} Downloaded
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="h-2 w-2 rounded-full bg-red-500" />
                          <span>
                            {backupActivities.filter((a) => a.action === 'restore').length} Restored
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Expandable Backup History (File-level detail) */}
            <div>
              <button
                type="button"
                onClick={() => {
                  if (!showHistory) fetchAllBackups()
                  setShowHistory(!showHistory)
                }}
                className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 hover:text-[#e94560] dark:hover:text-[#e94560] transition-colors"
              >
                {showHistory ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
                Backup Files History
              </button>

              {showHistory && (
                <div className="mt-3 rounded-lg border border-gray-200 dark:border-white/10 overflow-hidden">
                  {allBackupsLoading ? (
                    <div className="p-4 space-y-2">
                      <Skeleton className="h-8 w-full rounded" />
                      <Skeleton className="h-8 w-full rounded" />
                      <Skeleton className="h-8 w-full rounded" />
                    </div>
                  ) : allBackups.length === 0 ? (
                    <div className="p-6 text-center">
                      <p className="text-sm text-gray-500 dark:text-gray-400">No backup history available</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-64 overflow-y-auto custom-scrollbar">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-gray-50/80 hover:bg-gray-50/80">
                            <TableHead className="text-xs font-semibold text-gray-700">Date &amp; Time</TableHead>
                            <TableHead className="text-xs font-semibold text-gray-700">Type</TableHead>
                            <TableHead className="text-xs font-semibold text-gray-700">Size</TableHead>
                            <TableHead className="text-xs font-semibold text-gray-700">Created By</TableHead>
                            <TableHead className="text-xs font-semibold text-gray-700 w-[80px]">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {allBackups.map((backup) => (
                            <TableRow key={backup.id}>
                              <TableCell className="text-xs text-gray-600 dark:text-gray-300">
                                {formatBackupDate(backup.date)}
                              </TableCell>
                              <TableCell className="text-xs">
                                {backup.type === 'auto' ? (
                                  <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100 text-[10px] px-1.5 py-0 h-5 gap-1 border-0 dark:bg-blue-500/20 dark:text-blue-300">
                                    <Zap className="h-2.5 w-2.5" /> Auto
                                  </Badge>
                                ) : (
                                  <Badge className="bg-gray-100 text-gray-600 hover:bg-gray-100 text-[10px] px-1.5 py-0 h-5 border-0 dark:bg-white/10 dark:text-gray-300">
                                    Manual
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="text-xs text-gray-600 dark:text-gray-300">
                                {formatFileSize(backup.fileSize)}
                              </TableCell>
                              <TableCell className="text-xs text-gray-500 dark:text-gray-400">
                                <p>{backup.createdByName || 'System'}</p>
                              </TableCell>
                              <TableCell className="text-xs">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10"
                                  onClick={() => handleDownload(backup.id, backup.filename)}
                                  disabled={downloading}
                                >
                                  <ArrowDownToLine className="h-3 w-3 mr-1" />
                                  Save
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
