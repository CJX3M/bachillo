'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { adminService, NOT_ADMIN_MESSAGE, AiResult } from '@/services/adminService';
import AiSuggestion from '@/components/AiSuggestion';
import { getAddressFromCoords } from '@/services/geocodingService';

interface UnverifiedBump {
  id: string;
  location: {
    lat: number;
    lng: number;
  };
  address?: string;
  imageUrl: string;
  createdAt: string;
  ai?: AiResult;
}

const errorMessage = (err: unknown, fallback: string) =>
  err instanceof Error && err.message === NOT_ADMIN_MESSAGE ? NOT_ADMIN_MESSAGE : fallback;

export default function UnverifiedBumpsList({ onChange }: { onChange: () => void }) {
  const [bumps, setBumps] = useState<UnverifiedBump[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBumpsWithAddresses = async () => {
      try {
        const data = await adminService.getUnverifiedBumps();
        
        // Fetch addresses for all bumps
        const bumpsWithAddresses = await Promise.all(
          data.map(async (bump: UnverifiedBump) => {
            const address = await getAddressFromCoords(
              bump.location.lat,
              bump.location.lng
            );
            return { ...bump, address };
          })
        );
        
        setBumps(bumpsWithAddresses);
      } catch (err) {
        console.error('Error:', err);
        setError(errorMessage(err, 'Failed to fetch unverified bumps'));
      } finally {
        setLoading(false);
      }
    };

    fetchBumpsWithAddresses();
  }, []);

  const handleVerify = async (id: string) => {
    try {
      await adminService.verifyBump(id);
      setBumps((list) => list.filter(bump => bump.id !== id));
      onChange();
    } catch (err) {
      setError(errorMessage(err, 'Failed to verify bump'));
    }
  };

  const handleReject = async (id: string) => {
    try {
      await adminService.rejectBump(id);
      setBumps((list) => list.filter(bump => bump.id !== id));
      onChange();
    } catch (err) {
      setError(errorMessage(err, 'No se pudo rechazar el bache.'));
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('¿Eliminar este reporte? No se puede deshacer.')) return;
    try {
      await adminService.deleteBump(id);
      setBumps((list) => list.filter(bump => bump.id !== id));
      onChange();
    } catch (err) {
      setError(errorMessage(err, 'No se pudo eliminar el bache.'));
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('es-MX', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div>
      {loading ? (
        <p>Cargando...</p>
      ) : error ? (
        <p className="text-red-500">{error}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {bumps.map((bump) => (
            <div key={bump.id} className="bg-white rounded-lg shadow p-4 hover:shadow-lg transition-shadow">
              <div className="relative">
                <Image 
                  src={bump.imageUrl} 
                  alt="Bache" 
                  width={400}
                  height={300}
                  className="w-full h-48 object-cover rounded-lg mb-4"
                />
                <span className="absolute top-2 right-2 bg-red-500 text-white px-2 py-1 rounded-full text-xs">
                  No verificado
                </span>
              </div>
              <div className="space-y-2">
                <p className="text-sm text-gray-600 line-clamp-2">
                  {bump.address || `${bump.location.lat}, ${bump.location.lng}`}
                </p>
                <p className="text-sm text-gray-500">
                  Reportado el: {formatDate(bump.createdAt)}
                </p>
                {bump.ai && <AiSuggestion ai={bump.ai} />}
                <div className="flex gap-2 mt-4">
                  <button 
                    onClick={() => handleVerify(bump.id)}
                    className="flex-1 py-2 bg-green-500 text-white rounded hover:bg-green-600 transition-colors"
                  >
                    Aprobar
                  </button>
                  <button 
                    onClick={() => handleReject(bump.id)}
                    className="flex-1 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
                  >
                    Rechazar
                  </button>
                </div>
                <button
                  onClick={() => handleDelete(bump.id)}
                  className="w-full text-sm text-gray-500 underline hover:text-red-600"
                >
                  Eliminar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}