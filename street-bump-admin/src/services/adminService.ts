import { auth } from '@/config/firebase';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

export const NOT_ADMIN_MESSAGE = 'Esta cuenta no tiene permiso de administrador.';

const assertAllowed = (response: Response) => {
  if (response.status === 403) throw new Error(NOT_ADMIN_MESSAGE);
};

export interface YesterdayReport {
  day: string;
  count: number;
  text: string | null;
  hasMention: boolean;
}

export interface AiResult {
  decision: 'aprobado' | 'rechazado' | 'duda';
  motivo: string;
  datosPersonales: boolean;
}

export interface ReviewedBump {
  id: string;
  location: { lat: number; lng: number };
  address?: string;
  imageUrl: string;
  createdAt: string;
  ai?: AiResult;
  human?: { decision: 'aprobado' | 'rechazado' };
}

export interface AiStats {
  total: number;
  duda: number;
  aprobado: { coincide: number; difiere: number };
  rechazado: { coincide: number; difiere: number };
}

const adminRequest = async (path: string, init: { method?: string; body?: object } = {}) => {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('No authentication token available');

  const response = await fetch(`${API_URL}/admin${path}`, {
    method: init.method,
    headers: {
      'Authorization': `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {})
    },
    body: init.body ? JSON.stringify(init.body) : undefined
  });

  assertAllowed(response);
  if (!response.ok) {
    throw new Error(`Request to ${path} failed: ${response.status}`);
  }

  return response.json();
};

export const adminService = {
  rejectBump(id: string): Promise<{ id: string }> {
    return adminRequest(`/bumps/${id}/reject`, { method: 'PATCH' });
  },

  getRejectedBumps(): Promise<ReviewedBump[]> {
    return adminRequest('/bumps/rejected');
  },

  getAiApprovedBumps(): Promise<ReviewedBump[]> {
    return adminRequest('/bumps/ai-approved');
  },

  getAiStats(): Promise<AiStats> {
    return adminRequest('/ai/stats');
  },

  async getAiEnabled(): Promise<boolean> {
    return (await adminRequest('/ai/settings')).enabled;
  },

  async setAiEnabled(enabled: boolean): Promise<boolean> {
    return (await adminRequest('/ai/settings', { method: 'PATCH', body: { enabled } })).enabled;
  },

  async getYesterdayReport(): Promise<YesterdayReport> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('No authentication token available');

    const response = await fetch(`${API_URL}/admin/report/yesterday`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    assertAllowed(response);
    if (!response.ok) {
      throw new Error('Failed to fetch yesterday report');
    }

    return response.json();
  },

  async getUnverifiedBumps() {
    try {
      const token = await auth.currentUser?.getIdToken(true); // Force token refresh
      if (!token) {
        throw new Error('No authentication token available');
      }

      const response = await fetch(`${API_URL}/admin/bumps/unverified`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      assertAllowed(response);
      if (!response.ok) {
        console.error('API Error:', response.status, await response.text());
        throw new Error(`Failed to fetch unverified bumps: ${response.status}`);
      }

      return response.json();
    } catch (error) {
      console.error('Error in getUnverifiedBumps:', error);
      throw error;
    }
  },

  async verifyBump(id: string): Promise<{ success: boolean }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('No authentication token available');

    const response = await fetch(`${API_URL}/admin/bumps/${id}/verify`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    assertAllowed(response);
    if (!response.ok) {
      throw new Error('Failed to verify bump');
    }

    return response.json();
  },

  async getFixedBumps() {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('No authentication token available');

    const response = await fetch(`${API_URL}/admin/bumps/fixed`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    assertAllowed(response);
    if (!response.ok) {
      throw new Error('Failed to fetch fixed bumps');
    }

    return response.json();
  },

  async reopenBump(id: string): Promise<{ id: string; fixed: boolean }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('No authentication token available');

    const response = await fetch(`${API_URL}/admin/bumps/${id}/reopen`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    assertAllowed(response);
    if (!response.ok) {
      throw new Error('Failed to reopen bump');
    }

    return response.json();
  },

  async deleteBump(id: string): Promise<{ success: boolean }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('No authentication token available');

    const response = await fetch(`${API_URL}/admin/bumps/${id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    assertAllowed(response);
    if (!response.ok) {
      throw new Error('Failed to delete bump');
    }

    return response.json();
  }
};