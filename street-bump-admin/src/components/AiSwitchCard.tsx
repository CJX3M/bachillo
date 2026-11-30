'use client';

import { useState, useEffect } from 'react';
import { adminService, NOT_ADMIN_MESSAGE } from '@/services/adminService';

const errorMessage = (err: unknown, fallback: string) =>
  err instanceof Error && err.message === NOT_ADMIN_MESSAGE ? NOT_ADMIN_MESSAGE : fallback;

export default function AiSwitchCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminService
      .getAiEnabled()
      .then(setEnabled)
      .catch((err) => setError(errorMessage(err, 'No se pudo leer el estado de la IA.')));
  }, []);

  const toggle = async () => {
    setSaving(true);
    setError(null);
    try {
      setEnabled(await adminService.setAiEnabled(!enabled));
    } catch (err) {
      setError(errorMessage(err, 'No se pudo cambiar el interruptor.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-lg shadow p-4 mb-8 max-w-xl">
      <div className="flex items-center justify-between gap-4">
        <h2 id="ai-switch-title" className="text-xl font-bold text-gray-900">
          Revisión automática con IA
        </h2>
        {enabled !== null && (
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-labelledby="ai-switch-title"
            onClick={toggle}
            disabled={saving}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
              enabled ? 'bg-green-500' : 'bg-gray-300'
            }`}
          >
            <span
              className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white transition-transform ${
                enabled ? 'translate-x-5' : ''
              }`}
            />
          </button>
        )}
      </div>
      {enabled !== null && (
        <p className="mt-2 text-gray-700">
          {enabled
            ? 'Encendida: la IA aprueba y rechaza los reportes nuevos. Los dudosos quedan pendientes.'
            : 'Apagada: todos los reportes nuevos quedan pendientes para que los revises.'}
        </p>
      )}
      {enabled === null && !error && <p className="mt-2 text-gray-500">Cargando...</p>}
      {error && <p className="mt-2 text-red-500">{error}</p>}
    </section>
  );
}
