import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function AuthCodeErrorPage() {
    return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background p-4 text-center">
            <h1 className="text-2xl font-bold">Sign-in link invalid</h1>
            <p className="text-muted-foreground max-w-sm">This link has expired or was already used. Please try again.</p>
            <Link href="/login"><Button variant="outline">Back to Login</Button></Link>
        </div>
    )
}
