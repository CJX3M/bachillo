'use client';

import { useState, useEffect } from 'react';
import { adminService, AiStats } from '@/services/adminService';

export default function AiStatsLine({ refreshKey }: { refreshKey: number }) {
  const [stats, setStats] = useState<AiStats | null>(null);

  useEffect(() => {
    // Informative only: if it fails, the line is simply not shown.
    adminService.getAiStats().then(setStats).catch(() => setStats(null));
  }, [refreshKey]);

  if (!stats) return null;

  const agreed = stats.aprobado.coincide + stats.rechazado.coincide;
  const compared = agreed + stats.aprobado.difiere + stats.rechazado.difiere;
  if (!compared) return null;

  return (
    <p className="mb-4 text-sm text-gray-500">
      La IA coincidió contigo en {agreed} de {compared}.
    </p>
  );
}
