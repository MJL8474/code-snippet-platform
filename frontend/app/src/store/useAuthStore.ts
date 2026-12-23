import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface AuthState {
  token: string
  username: string
  useMock: boolean
  baseUrl: string
  setSettings: (settings: { useMock?: boolean; baseUrl?: string }) => void
  login: (username: string, token: string) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: 'demo-local-jwt-token',
      username: 'admin',
      useMock: true,
      baseUrl: 'http://localhost:8080',
      setSettings: (settings) => set(settings),
      login: (username, token) => set({ username, token }),
      logout: () => set({ token: '', username: '' }),
    }),
    { name: 'snippet-auth-store' },
  ),
)
