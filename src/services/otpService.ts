import { User } from 'firebase/auth';

const API_URL = 'http://localhost:3001/api/otp';

export const otpService = {
  async requestOtp(user: User): Promise<void> {
    const token = await user.getIdToken();
    const res = await fetch(`${API_URL}/request`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Erreur lors de la demande du code');
    }
  },

  async verifyOtp(user: User, code: string): Promise<void> {
    const token = await user.getIdToken();
    const res = await fetch(`${API_URL}/verify`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ code })
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Code invalide ou expiré');
    }
  }
};
