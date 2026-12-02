import { create } from 'zustand';
import { User } from 'firebase/auth';
import { UserProfile } from '../services/userService';

interface AuthState {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  profileError: boolean;
  setUser: (user: User | null) => void;
  setProfile: (profile: UserProfile | null) => void;
  setLoading: (loading: boolean) => void;
  setProfileError: (hasError: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  profile: null,
  loading: true,
  profileError: false,
  setUser: (user) => set({ user }),
  setProfile: (profile) => set({ profile }),
  setLoading: (loading) => set({ loading }),
  setProfileError: (profileError) => set({ profileError }),
}));
