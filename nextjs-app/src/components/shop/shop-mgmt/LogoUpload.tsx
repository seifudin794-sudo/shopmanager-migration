import type { RefObject } from 'react'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ImageIcon, Upload, Trash2 } from 'lucide-react'

interface LogoUploadProps {
  logoUrl: string
  fileInputRef: RefObject<HTMLInputElement | null>
  handleLogoClick: () => void
  handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  handleRemoveLogo: () => void
}

export function LogoUpload({ logoUrl, fileInputRef, handleLogoClick, handleFileChange, handleRemoveLogo }: LogoUploadProps) {
  return (
    <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
      <CardHeader className="pb-4 border-b dark:border-white/10">
        <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
          <ImageIcon className="h-4 w-4 text-[#e94560]" />
          Shop Logo / Picture
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-5">
        <div
          onClick={handleLogoClick}
          className="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors min-h-[160px] flex flex-col items-center justify-center hover:bg-gray-50 dark:hover:bg-white/5 dark:border-white/10"
        >
          {logoUrl ? (
            <div className="space-y-4 w-full">
              <img
                src={logoUrl}
                alt="Shop logo"
                className="max-h-40 mx-auto object-contain rounded-lg"
              />
              <div className="flex items-center justify-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="dark:bg-white/5 dark:border-white/10 dark:text-white"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleLogoClick()
                  }}
                >
                  <Upload className="h-3.5 w-3.5 mr-1.5" />
                  Change Logo
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-red-500 border-red-200 hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleRemoveLogo()
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  Remove Logo
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-center h-12 w-12 rounded-full bg-[#e94560]/10 mx-auto">
                <Upload className="h-6 w-6 text-[#e94560]" />
              </div>
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Upload Shop Logo
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-500">
                Drag &amp; drop or click to upload
              </p>
              <p className="text-xs text-gray-400 dark:text-gray-600">
                PNG, JPG, WEBP up to 2MB
              </p>
            </div>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept="image/*"
          onChange={handleFileChange}
        />
      </CardContent>
    </Card>
  )
}
