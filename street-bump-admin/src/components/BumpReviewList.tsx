'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { adminService, NOT_ADMIN_MESSAGE, ReviewedBump } from '@/services/adminService';
import AiSuggestion from '@/components/AiSuggestion';

interface Action {
  label: string;
  color: string;
  run: (id: string) => Promise<unknown>;
  // Records that the admin agrees: the bump stays in this list.
  confirms?: boolean;
}

interface List {
  load: () => Promise<ReviewedBump[]>;
  empty: string;
  actions: Action[];
  canDelete: boolean;
}

// Bumps that already have a decision, so it can be confirmed or corrected.
const LISTS: Record<'rejected' | 'aiApproved', List> = {
  rejected: {
    load: () => adminService.getRejectedBumps(),
    empty: 'No hay reportes rechazados.',
    actions: [
      { label: 'Aprobar', color: 'bg-green-500 hover:bg-green-600', run: (id: string) => adminService.verifyBump(id) },
      // Without this, agreeing with a rejection by the AI would never be counted.
      {
        label: 'Confirmar rechazo',
        color: 'bg-gray-500 hover:bg-gray-600',
        run: (id: string) => adminService.rejectBump(id),
        confirms: true,
      },
    ],
    canDelete: true,
  },
  aiApproved: {
    load: () => adminService.getAiApprovedBumps(),
    empty: 'No hay aprobados por la IA sin revisar.',
    actions: [
      { label: 'Confirmar', color: 'bg-green-500 hover:bg-green-600', run: (id: string) => adminService.verifyBump(id) },
      { label: 'Rechazar', color: 'bg-red-500 hover:bg-red-600', run: (id: string) => adminService.rejectBump(id) },
    ],
    canDelete: false,
  },
};

const errorMessage = (err: unknown, fallback: string) =>
  err instanceof Error && err.message === NOT_ADMIN_MESSAGE ? NOT_ADMIN_MESSAGE : fallback;

const formatDate = (dateString: string) =>
  new Date(dateString).toLocaleString('es-MX', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

interface Props {
  kind: keyof typeof LISTS;
  // Changes whenever a decision is taken anywhere on the page.
  refreshKey: number;
  onChange: () => void;
}

export default function BumpReviewList({ kind, refreshKey, onChange }: Props) {
  const list = LISTS[kind];
  const [bumps, setBumps] = useState<ReviewedBump[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    LISTS[kind]
      .load()
      .then((data) => {
        if (!current) return;
        setBumps(data);
        setError(null);
      })
      .catch((err) => current && setError(errorMessage(err, 'No se pudo cargar la lista.')))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [kind, refreshKey]);

  const apply = async (id: string, run: Action['run'], confirms = false) => {
    try {
      setError(null);
      await run(id);
      // A confirmed bump stays: the reload brings it back with the human decision.
      if (!confirms) setBumps((items) => items.filter((bump) => bump.id !== id));
      onChange();
    } catch (err) {
      setError(errorMessage(err, 'No se pudo guardar el cambio.'));
    }
  };

  const handleDelete = (id: string) => {
    if (!window.confirm('¿Eliminar este reporte? No se puede deshacer.')) return;
    apply(id, (bumpId) => adminService.deleteBump(bumpId));
  };

  if (loading) return <p>Cargando...</p>;

  return (
    <div>
      {error && <p className="mb-4 text-red-500">{error}</p>}
      {!error && bumps.length === 0 && <p className="text-gray-500">{list.empty}</p>}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {bumps.map((bump) => (
          <div key={bump.id} className="bg-white rounded-lg shadow p-4">
            <Image
              src={bump.imageUrl}
              alt="Bache"
              width={400}
              height={300}
              className="w-full h-48 object-cover rounded-lg mb-4"
            />
            <div className="space-y-2">
              <p className="text-sm text-gray-600 line-clamp-2">
                {bump.address || `${bump.location.lat}, ${bump.location.lng}`}
              </p>
              <p className="text-sm text-gray-500">Reportado el: {formatDate(bump.createdAt)}</p>
              {kind === 'rejected' && !bump.human && (
                <p className="text-sm font-semibold text-red-600">Rechazado por la IA</p>
              )}
              {bump.ai && <AiSuggestion ai={bump.ai} />}
              <div className="flex gap-2">
                {list.actions.filter((action) => !action.confirms || !bump.human).map((action) => (
                  <button
                    key={action.label}
                    onClick={() => apply(bump.id, action.run, action.confirms)}
                    className={`flex-1 py-2 text-white rounded transition-colors ${action.color}`}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
              {list.canDelete && (
                <button
                  onClick={() => handleDelete(bump.id)}
                  className="w-full text-sm text-gray-500 underline hover:text-red-600"
                >
                  Eliminar
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
