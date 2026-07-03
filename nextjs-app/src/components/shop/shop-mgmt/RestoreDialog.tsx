import type { BackupEntry } from './types'
import { formatBackupDate } from './types'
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
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface RestoreDialogProps {
  showRestoreDialog: boolean
  selectedBackupEntry: BackupEntry | null
  setShowRestoreDialog: (v: boolean) => void
  handleRestore: () => void
}

export function RestoreDialog({ showRestoreDialog, selectedBackupEntry, setShowRestoreDialog, handleRestore }: RestoreDialogProps) {
  return (
    <AlertDialog open={showRestoreDialog} onOpenChange={setShowRestoreDialog}>
      <AlertDialogContent className="dark:bg-gray-900 dark:border-white/10">
        <AlertDialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="flex items-center justify-center h-10 w-10 rounded-full bg-red-100 dark:bg-red-500/15">
              <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
            </div>
            <AlertDialogTitle className="text-lg dark:text-white">Restore from Backup?</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="dark:text-gray-400 text-sm leading-relaxed">
            <span className="font-semibold text-red-600 dark:text-red-400">⚠ Warning:</span> This will replace
            your current database with the backup from{' '}
            <span className="font-semibold">
              {selectedBackupEntry ? formatBackupDate(selectedBackupEntry.date) : 'the selected date'}
            </span>
            . All changes made after that date will be lost. This action cannot be undone.
            <br />
            <br />
            A safety copy of your current database will be created before restoring.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="dark:bg-white/5 dark:border-white/10 dark:text-white">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleRestore}
            className="bg-red-600 hover:bg-red-700 text-white rounded-lg"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Yes, Restore Backup
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
