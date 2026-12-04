'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { PageShell, SectionTitle } from '@/components/dashboard/page-shell'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EXPIRY_OPTIONS, ExpiryType, calculateExpiryDate } from '@/lib/file-hosting'
import { Upload, X, File as FileIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

export default function UploadPage() {
    const router = useRouter()
    const [file, setFile] = useState<File | null>(null)
    const [uploading, setUploading] = useState(false)
    const [expiry, setExpiry] = useState<ExpiryType>('never')
    const [mimeType, setMimeType] = useState('')
    const inputRef = useRef<HTMLInputElement>(null)
    const supabase = createClient()
    const queryClient = useQueryClient()

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const selectedFile = e.target.files[0]
            setFile(selectedFile)
            setMimeType(selectedFile.type || 'application/octet-stream')
        }
    }

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault()
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            const selectedFile = e.dataTransfer.files[0]
            setFile(selectedFile)
            setMimeType(selectedFile.type || 'application/octet-stream')
        }
    }

    const handleUpload = async () => {
        if (!file) return

        try {
            setUploading(true)
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) throw new Error('Not authenticated')

            const fileExt = file.name.split('.').pop()
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`
            const filePath = `${user.id}/${fileName}`

            // 1. Upload to Storage
            const { error: uploadError } = await supabase.storage
                .from('hosted_files')
                .upload(filePath, file)

            if (uploadError) throw uploadError

            // 2. Insert Metadata into DB
            const expiryDate = calculateExpiryDate(expiry)
            const { error: dbError } = await supabase
                .from('hosted_files')
                .insert({
                    user_id: user.id,
                    name: file.name,
                    storage_path: filePath,
                    mime_type: mimeType,
                    size: file.size,
                    expiry_type: expiry,
                    expires_at: expiryDate ? expiryDate.toISOString() : null,
                })

            if (dbError) throw dbError

            toast.success('File uploaded successfully')
            await queryClient.invalidateQueries({ queryKey: ['hosted_files'] })
            router.push('/files')
        } catch (error: any) {
            console.error('Upload error:', error)
            toast.error(error.message || 'Failed to upload file')
        } finally {
            setUploading(false)
        }
    }

    return (
        <PageShell
            title="Upload file"
            description="Upload a file to host and share."
            className="max-w-2xl"
            actions={<>
                <Button variant="ghost" size="sm" onClick={() => router.back()}>Cancel</Button>
                <Button size="sm" onClick={handleUpload} disabled={!file || uploading}>
                    <Upload className="h-3.5 w-3.5 mr-1.5" /> {uploading ? 'Uploading…' : 'Upload'}
                </Button>
            </>}
        >
            <div className="rounded-lg border bg-card divide-y">
                <section className="p-6 space-y-3">
                    <SectionTitle>File</SectionTitle>
                    {!file ? (
                        <div
                            role="button"
                            tabIndex={0}
                            className="rounded-lg border-2 border-dashed p-10 text-center hover:bg-muted/40 hover:border-primary/40 transition-colors cursor-pointer"
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={handleDrop}
                            onClick={() => inputRef.current?.click()}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click() }}
                        >
                            <div className="h-10 w-10 mx-auto rounded-full bg-muted flex items-center justify-center mb-3">
                                <Upload className="h-5 w-5 text-muted-foreground" />
                            </div>
                            <p className="text-sm font-medium">Drop a file here</p>
                            <p className="text-xs text-muted-foreground mt-1">or click to browse</p>
                            <input ref={inputRef} type="file" className="hidden" onChange={handleFileSelect} />
                        </div>
                    ) : (
                        <div className="flex items-center gap-3 rounded-md border p-3 bg-muted/20">
                            <div className="h-9 w-9 shrink-0 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                                <FileIcon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium truncate">{file.name}</p>
                                <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(2)} KB</p>
                            </div>
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setFile(null)} aria-label="Remove file">
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                    )}
                </section>

                <section className="p-6 space-y-5">
                    <SectionTitle>Settings</SectionTitle>
                    <div className="space-y-2">
                        <Label className="text-xs font-medium">Expires in</Label>
                        <Select value={expiry} onValueChange={(v) => setExpiry(v as ExpiryType)}>
                            <SelectTrigger>
                                <SelectValue placeholder="Select expiry" />
                            </SelectTrigger>
                            <SelectContent>
                                {EXPIRY_OPTIONS.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-xs font-medium" htmlFor="mime">MIME type</Label>
                        <div className="flex gap-2">
                            <Input
                                id="mime"
                                value={mimeType}
                                onChange={(e) => setMimeType(e.target.value)}
                                placeholder="e.g. application/json"
                                className="font-mono text-sm"
                            />
                            <Button
                                variant="outline"
                                onClick={() => setMimeType(file?.type || 'application/octet-stream')}
                                title="Reset to detected type"
                            >
                                Reset
                            </Button>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Override the detected type if needed, e.g. force text/plain for a .js file.
                        </p>
                    </div>
                </section>
            </div>
        </PageShell>
    )
}
