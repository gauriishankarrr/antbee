'use client'

import { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { PageShell, SectionTitle, Shimmer } from '@/components/dashboard/page-shell'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { MonacoEditor } from '@/components/ui/monaco-editor'
import { EXPIRY_OPTIONS, ExpiryType, calculateExpiryDate } from '@/lib/file-hosting'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Save, Loader2 } from 'lucide-react'

export default function EditHtmlPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params)
    const router = useRouter()
    const supabase = createClient()
    const queryClient = useQueryClient()

    const [name, setName] = useState('')
    const [code, setCode] = useState('')
    const [originalPath, setOriginalPath] = useState('')
    const [expiry, setExpiry] = useState<ExpiryType>('never')
    const [originalExpiry, setOriginalExpiry] = useState<ExpiryType>('never')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        const fetchFile = async () => {
            try {
                // 1. Get Metadata
                const { data: fileData, error: dbError } = await supabase
                    .from('hosted_files')
                    .select('*')
                    .eq('id', id)
                    .single()

                if (dbError) throw dbError

                setName(fileData.name)
                setOriginalPath(fileData.storage_path)
                setExpiry(fileData.expiry_type as ExpiryType)
                setOriginalExpiry(fileData.expiry_type as ExpiryType)

                // 2. Download Content
                const { data: blob, error: storageError } = await supabase.storage
                    .from('hosted_files')
                    .download(fileData.storage_path)

                if (storageError) throw storageError

                const text = await blob.text()
                setCode(text)

            } catch (error) {
                console.error('Error loading file:', error)
                toast.error('Failed to load file')
                router.push('/host-html')
            } finally {
                setLoading(false)
            }
        }

        fetchFile()
    }, [id, router, supabase])

    const handleSave = async () => {
        try {
            setSaving(true)
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) throw new Error('Not authenticated')

            const safeName = name.endsWith('.html') ? name : `${name}.html`
            // Keep original path if name hasn't changed to avoid clutter? 
            // Actually, if name changes, we should probably generate new path or rename. 
            // For simplicity, let's keep original path unless we want to support renaming deeply.
            // If we just overwrite the blob at originalPath, the name in DB is just metadata. 
            // So we can update name in DB and overwrite content at storage_path.

            const blob = new Blob([code], { type: 'text/html' })
            const fileToUpload = new File([blob], safeName, { type: 'text/html' })

            // 1. Upload/Overwrite
            const { error: uploadError } = await supabase.storage
                .from('hosted_files')
                .upload(originalPath, fileToUpload, { upsert: true })

            if (uploadError) throw uploadError

            // 2. Update DB
            const updates: any = {
                name: safeName,
                size: fileToUpload.size,
            }

            // Only restart the expiry clock (from now) when the expiry option actually changed.
            if (expiry !== originalExpiry) {
                const newExpiryDate = calculateExpiryDate(expiry)
                updates.expiry_type = expiry
                updates.expires_at = newExpiryDate ? newExpiryDate.toISOString() : null
            }

            const { error: dbError } = await supabase
                .from('hosted_files')
                .update(updates)
                .eq('id', id)

            if (dbError) throw dbError

            setOriginalExpiry(expiry)
            toast.success('File saved successfully')
            await queryClient.invalidateQueries({ queryKey: ['hosted_html'] })

        } catch (error: any) {
            console.error('Error saving HTML:', error)
            toast.error(error.message || 'Failed to save HTML')
        } finally {
            setSaving(false)
        }
    }

    if (loading) {
        return (
            <div className="flex h-full flex-col">
                <div className="h-16 border-b bg-card px-6 flex items-center"><Shimmer className="h-4 w-48" /></div>
                <div className="flex-1 p-6 space-y-3">{Array.from({ length: 12 }, (_, i) => <Shimmer key={i} className="h-3" />)}</div>
            </div>
        )
    }

    return (
        <PageShell
            full
            title={<span className="font-mono">{name || 'Edit page'}</span>}
            description="Edit the content and settings of your hosted page."
            actions={<>
                <Button variant="ghost" size="sm" onClick={() => router.back()}>Back</Button>
                <Button size="sm" onClick={handleSave} disabled={saving}>
                    {saving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                    {saving ? 'Saving…' : 'Save'}
                </Button>
            </>}
        >
            <div className="h-full grid grid-cols-1 lg:grid-cols-[20rem_1fr] overflow-y-auto lg:overflow-hidden">
                <aside className="border-b lg:border-b-0 lg:border-r bg-muted/10 divide-y lg:overflow-y-auto">
                    <section className="p-6 space-y-5">
                        <SectionTitle>Page</SectionTitle>
                        <div className="space-y-2">
                            <Label className="text-xs font-medium" htmlFor="page-name">Page name</Label>
                            <Input
                                id="page-name"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="my-page.html"
                                className="font-mono text-sm"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-xs font-medium">Expires in</Label>
                            <Select value={expiry} onValueChange={(v) => setExpiry(v as ExpiryType)}>
                                <SelectTrigger>
                                    <SelectValue />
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
                    </section>
                    <section className="p-6">
                        <div className="flex items-start gap-2.5 text-xs text-muted-foreground leading-relaxed">
                            <Check className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary" />
                            <p>Served with <code className="font-mono text-foreground">Content-Type: text/html</code>, so the link renders as a web page.</p>
                        </div>
                    </section>
                </aside>

                <div className="relative min-h-[600px] lg:min-h-0">
                    <MonacoEditor
                        value={code}
                        onChange={(val) => setCode(val || '')}
                        language="html"
                        className="absolute inset-0"
                    />
                </div>
            </div>
        </PageShell>
    )
}
