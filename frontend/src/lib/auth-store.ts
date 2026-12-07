import { create } from "zustand";

// The access token lives only in memory. The refresh token is an httpOnly cookie the
// page can't read, so a reload costs one POST /auth/refresh and nothing is in storage.
interface AuthState {
  accessToken: string | null;
  setAccessToken: (token: string | null) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  setAccessToken: (accessToken) => set({ accessToken }),
}));
