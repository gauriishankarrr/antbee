'use client'

import { useState } from 'react'
import { MonacoEditor } from '@/components/ui/monaco-editor'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Download, Code, Eye, FileText, Image as ImageIcon, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import Link from 'next/link'

const TAB = "rounded-none border-b-2 border-transparent px-3 h-11 text-xs font-medium uppercase tracking-wide data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"

const formatSize = (b: number) => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`

interface ViewClientProps {
    id: string
    name: string
    mimeType: string
    size: number
}

export function ViewClient({ id, name, mimeType, size }: ViewClientProps) {
    const [content, setContent] = useState<string>('')
    const [loadingContent, setLoadingContent] = useState(false)

    // IMPORTANT: Using the new slug-based API route
    const rawUrl = `/api/content/${id}/${name}`

    // Simple helpers for display logic
    const isImage = mimeType.startsWith('image/')
    // Broad check for text-like content to allow Code view
    const isText = mimeType.startsWith('text/') ||
        mimeType.includes('json') ||
        mimeType.includes('xml') ||
        mimeType.includes('javascript') ||
        mimeType.includes('typescript') ||
        mimeType.includes('css') ||
        mimeType.includes('html')

    const handleTabChange = async (value: string) => {
        if (value === 'code' && !content) {
            setLoadingContent(true)
            try {
                const res = await fetch(rawUrl)
                if (!res.ok) throw new Error('Failed to load content')
                const text = await res.text()
                setContent(text)
            } catch (error) {
                console.error('Error loading content:', error)
                toast.error('Failed to load code content')
            } finally {
                setLoadingContent(false)
            }
        }
    }

    const getLanguage = () => {
        if (mimeType.includes('json')) return 'json'
        if (mimeType.includes('html')) return 'html'
        if (mimeType.includes('javascript')) return 'javascript'
        if (mimeType.includes('typescript')) return 'typescript'
        if (mimeType.includes('css')) return 'css'
        if (mimeType.includes('markdown')) return 'markdown'
        return 'plaintext'
    }

    return (
        <div className="flex flex-col h-screen bg-background">
            <Tabs defaultValue="preview" className="flex-1 min-h-0 flex flex-col gap-0" onValueChange={handleTabChange}>
                <header className="flex flex-wrap items-center gap-x-3 gap-y-3 min-h-16 px-4 md:px-6 py-3 border-b bg-card shrink-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        {isImage ? <ImageIcon className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                        <h1 className="text-base font-semibold truncate">{name}</h1>
                        <p className="text-xs text-muted-foreground font-mono truncate">{mimeType} · {formatSize(size)}</p>
                    </div>
                    <Button variant="outline" size="sm" className="ml-auto" asChild>
                        <Link href={rawUrl} target="_blank" prefetch={false}>
                            <Download className="h-3.5 w-3.5 mr-1.5" /> Download
                        </Link>
                    </Button>
                </header>

                <TabsList className="h-auto w-full justify-start rounded-none border-b bg-card p-0 px-3 shrink-0">
                    <TabsTrigger value="preview" className={TAB}>
                        <Eye className="h-3.5 w-3.5 mr-1.5" /> Preview
                    </TabsTrigger>
                    <TabsTrigger value="code" className={TAB} disabled={!isText} title={isText ? undefined : 'Not a text file'}>
                        <Code className="h-3.5 w-3.5 mr-1.5" /> Source
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="preview" className="mt-0 flex-1 min-h-0 relative bg-muted/20">
                    {isImage ? (
                        <div className="w-full h-full flex items-center justify-center overflow-auto p-6">
                            <img src={rawUrl} alt={name} className="max-w-full max-h-full object-contain rounded-md border shadow-sm bg-card" />
                        </div>
                    ) : (
                        <iframe
                            src={rawUrl}
                            className="w-full h-full border-none bg-white"
                            sandbox="allow-scripts"
                            title="File Preview"
                        />
                    )}
                </TabsContent>

                <TabsContent value="code" className="mt-0 flex-1 min-h-0">
                    {loadingContent ? (
                        <div className="flex items-center justify-center gap-2 h-full text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" /> Loading source…
                        </div>
                    ) : (
                        <MonacoEditor
                            value={content}
                            language={getLanguage()}
                            readOnly={true}
                            className="h-full"
                        />
                    )}
                </TabsContent>
            </Tabs>
        </div>
    )
}
