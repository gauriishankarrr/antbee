'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { PageShell, SectionTitle } from '@/components/dashboard/page-shell'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { MonacoEditor } from '@/components/ui/monaco-editor'
import { EXPIRY_OPTIONS, ExpiryType, calculateExpiryDate } from '@/lib/file-hosting'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { Upload, FileCode, Check } from 'lucide-react'

const TAB = "rounded-none border-b-2 border-transparent px-3 h-11 text-xs font-medium uppercase tracking-wide data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"

export default function HostHtmlCreatePage() {
    const router = useRouter()
    const supabase = createClient()
    const queryClient = useQueryClient()

    const [name, setName] = useState('') // empty = random name on save
    const [code, setCode] = useState('<!DOCTYPE html>\n<html>\n<head>\n  <title>My Page</title>\n</head>\n<body>\n  <h1>Hello World</h1>\n</body>\n</html>')
    const [file, setFile] = useState<File | null>(null)
    const [expiry, setExpiry] = useState<ExpiryType>('never')
    const [loading, setLoading] = useState(false)
    const [activeTab, setActiveTab] = useState('code')

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const selectedFile = e.target.files[0]
            if (selectedFile.type !== 'text/html' && !selectedFile.name.endsWith('.html')) {
                toast.error('Only HTML files are supported')
                return
            }
            setFile(selectedFile)
            setName(selectedFile.name)
        }
    }

    const handleSave = async () => {
        try {
            setLoading(true)
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) throw new Error('Not authenticated')

            let fileToUpload: File

            if (activeTab === 'code') {
                const blob = new Blob([code], { type: 'text/html' })
                fileToUpload = new File([blob], name, { type: 'text/html' })
            } else {
                if (!file) {
                    toast.error('Please select a file')
                    return
                }
                fileToUpload = file
            }

            const base = name.trim() || `page-${Math.random().toString(36).substring(7)}`
            const safeName = base.endsWith('.html') ? base : `${base}.html`
            const filePath = `${user.id}/${Date.now()}_${safeName}`

            // 1. Upload
            const { error: uploadError } = await supabase.storage
                .from('hosted_files')
                .upload(filePath, fileToUpload)

            if (uploadError) throw uploadError

            // 2. Insert DB
            const expiryDate = calculateExpiryDate(expiry)
            const { error: dbError } = await supabase
                .from('hosted_files')
                .insert({
                    user_id: user.id,
                    name: safeName,
                    storage_path: filePath,
                    mime_type: 'text/html',
                    size: fileToUpload.size,
                    expiry_type: expiry,
                    expires_at: expiryDate ? expiryDate.toISOString() : null,
                })

            if (dbError) throw dbError

            toast.success('HTML Page hosted successfully')
            await queryClient.invalidateQueries({ queryKey: ['hosted_html'] })
            // Redirect to list
            router.push('/host-html')

        } catch (error: any) {
            console.error('Error hosting HTML:', error)
            toast.error(error.message || 'Failed to host HTML')
        } finally {
            setLoading(false)
        }
    }

    return (
        <PageShell
            full
            title="New HTML page"
            description="Paste code or upload a file to host it as a standalone page."
            actions={<>
                <Button variant="ghost" size="sm" onClick={() => router.back()}>Cancel</Button>
                <Button size="sm" onClick={handleSave} disabled={loading}>
                    <Check className="h-3.5 w-3.5 mr-1.5" /> {loading ? 'Hosting…' : 'Host page'}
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
                                placeholder="Random name if empty"
                                className="font-mono text-sm"
                            />
                            <p className="text-xs text-muted-foreground">The URL ends with this file name.</p>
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

                <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col min-h-[600px] lg:min-h-0">
                    <TabsList className="h-auto w-full justify-start rounded-none border-b bg-card p-0 px-3 shrink-0">
                        <TabsTrigger value="code" className={TAB}><FileCode className="h-3.5 w-3.5 mr-1.5" /> Paste code</TabsTrigger>
                        <TabsTrigger value="upload" className={TAB}><Upload className="h-3.5 w-3.5 mr-1.5" /> Upload file</TabsTrigger>
                    </TabsList>

                    <TabsContent value="code" className="flex-1 mt-0 relative min-h-0">
                        <MonacoEditor
                            value={code}
                            onChange={(val) => setCode(val || '')}
                            language="html"
                            className="absolute inset-0"
                        />
                    </TabsContent>

                    <TabsContent value="upload" className="flex-1 mt-0 min-h-0 p-6">
                        {!file ? (
                            <label className="relative h-full min-h-64 rounded-lg border-2 border-dashed flex flex-col items-center justify-center text-center cursor-pointer hover:bg-muted/40 hover:border-primary/40 transition-colors">
                                <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center mb-3">
                                    <Upload className="h-5 w-5 text-muted-foreground" />
                                </div>
                                <p className="text-sm font-medium">Drop an HTML file here</p>
                                <p className="text-xs text-muted-foreground mt-1">or click to browse</p>
                                <input
                                    type="file"
                                    accept=".html,text/html"
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                    onChange={handleFileSelect}
                                />
                            </label>
                        ) : (
                            <div className="flex items-center gap-3 rounded-md border p-3 bg-muted/20 max-w-lg">
                                <div className="h-9 w-9 shrink-0 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                                    <FileCode className="h-4 w-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium truncate">{file.name}</p>
                                    <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(2)} KB</p>
                                </div>
                                <Button variant="outline" size="sm" onClick={() => setFile(null)}>Change</Button>
                            </div>
                        )}
                    </TabsContent>
                </Tabs>
            </div>
        </PageShell>
    )
}
