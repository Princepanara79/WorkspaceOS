'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/api-client';
import type { MePayload } from '@/components/AppShell';

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    apiRequest<MePayload>('/api/v1/auth/me')
      .then((me) => {
        if (me.user.mustChangePassword) {
          router.replace('/reset-password?mode=change');
        } else if (me.activeRole === 'OWNER') {
          router.replace('/users');
        } else {
          router.replace('/settings');
        }
      })
      .catch(() => {
        router.replace('/login');
      });
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
      Loading WorkshopOS...
    </div>
  );
}
