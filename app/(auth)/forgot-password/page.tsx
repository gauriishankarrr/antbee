'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthCard, FormError } from '@/components/auth-card'
import { Loader2, MailCheck } from 'lucide-react'
import Link from 'next/link'

const backToLogin = <Link href="/login" className="font-medium text-primary hover:underline">Back to sign in</Link>

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState('')
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [success, setSuccess] = useState(false)
    const supabase = createClient()

    const handleReset = async (e: React.FormEvent) => {
        e.preventDefault()
        setIsLoading(true)
        setError(null)

        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${location.origin}/auth/callback?next=/auth/update-password`,
        })

        if (error) {
            setError(error.message)
            setIsLoading(false)
        } else {
            setSuccess(true)
            setIsLoading(false)
        }
    }

    if (success) {
        return (
            <AuthCard
                title="Check your email"
                description={<>We sent a password reset link to <span className="font-medium text-foreground">{email}</span>.</>}
                footer={backToLogin}
            >
                <div className="flex justify-center">
                    <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                        <MailCheck className="h-5 w-5 text-primary" />
                    </div>
                </div>
            </AuthCard>
        )
    }

    return (
        <AuthCard
            title="Forgot your password?"
            description="Enter your email and we'll send you a link to reset it."
            footer={backToLogin}
        >
            <form onSubmit={handleReset} className="space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="email" className="text-xs font-medium">Email</Label>
                    <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="name@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                    />
                </div>

                {error && <FormError>{error}</FormError>}

                <Button type="submit" className="w-full" disabled={isLoading}>
                    {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {isLoading ? 'Sending…' : 'Send reset link'}
                </Button>
            </form>
        </AuthCard>
    )
}
