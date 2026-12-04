import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { AuthCard } from '@/components/auth-card'

export default function AuthCodeErrorPage() {
    return (
        <AuthCard title="Sign-in link invalid" description="This link has expired or was already used. Please try again.">
            <Button variant="outline" className="w-full" asChild>
                <Link href="/login">Back to sign in</Link>
            </Button>
        </AuthCard>
    )
}
