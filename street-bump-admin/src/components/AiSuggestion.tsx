import { AiResult } from '@/services/adminService';

const LABELS = { aprobado: 'Aprobar', rechazado: 'Rechazar', duda: 'Duda' };

export default function AiSuggestion({ ai }: { ai: AiResult }) {
  return (
    <div className="rounded bg-gray-100 p-2 text-sm text-gray-700">
      <p className="font-semibold">Sugerencia de la IA: {LABELS[ai.decision]}</p>
      <p>{ai.motivo}</p>
      {ai.datosPersonales && <p className="text-yellow-700">Posibles caras o placas.</p>}
    </div>
  );
}
