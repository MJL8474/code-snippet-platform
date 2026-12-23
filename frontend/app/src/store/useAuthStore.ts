import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface AuthState {
  token: string
  username: string
  userId: string
  useMock: boolean
  baseUrl: string
  setSettings: (settings: { useMock?: boolean; baseUrl?: string }) => void
  login: (username: string, token: string, userId?: string) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: 'demo-local-jwt-token',
      username: 'admin',
      userId: '1',
      useMock: true,
      baseUrl: 'http://localhost:8080',
      setSettings: (settings) => set(settings),
      login: (username, token, userId) => set({ username, token, ...(userId ? { userId } : {}) }),
      logout: () => set({ token: '', username: '' }),
    }),
    { name: 'snippet-auth-store' },
  ),
)
