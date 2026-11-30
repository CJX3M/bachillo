'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import UnverifiedBumpsList from '@/components/UnverifiedBumpsList';
import FixedBumpsList from '@/components/FixedBumpsList';
import XReportCard from '@/components/XReportCard';
import AiSwitchCard from '@/components/AiSwitchCard';
import AiStatsLine from '@/components/AiStatsLine';
import BumpReviewList from '@/components/BumpReviewList';
import { useCallback, useEffect, useState } from 'react';

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  // Counts decisions so the review lists and the agreement line reload.
  const [changes, setChanges] = useState(0);
  const handleChange = useCallback(() => setChanges((count) => count + 1), []);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/');
    }
  }, [loading, user, router]);

  if (loading || !user) return null;

  return (
    <div className="p-6">
      <XReportCard />
      <AiSwitchCard />

      <header className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Reportes Pendientes</h1>
      </header>

      <AiStatsLine refreshKey={changes} />
      <UnverifiedBumpsList onChange={handleChange} />

      <h2 className="text-xl font-bold mt-10 mb-4">Aprobados por la IA</h2>
      <BumpReviewList kind="aiApproved" refreshKey={changes} onChange={handleChange} />

      <h2 className="text-xl font-bold mt-10 mb-4">Rechazados</h2>
      <BumpReviewList kind="rejected" refreshKey={changes} onChange={handleChange} />

      <h2 className="text-xl font-bold mt-10 mb-4">Atendidos</h2>
      <FixedBumpsList />
    </div>
  );
}
