import axios, { AxiosError } from 'axios'
import { useAuthStore } from '@/store/useAuthStore'

export interface ApiEnvelope<T> {
  code: number
  msg?: string
  message?: string
  data: T
}

export const apiClient = axios.create({
  baseURL: 'http://localhost:8080/api',
  timeout: 12000,
  headers: { 'Content-Type': 'application/json' },
})

apiClient.interceptors.request.use((config) => {
  const { token, baseUrl } = useAuthStore.getState()
  config.baseURL = `${baseUrl.replace(/\/$/, '')}/api`
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => {
    const body = response.data as ApiEnvelope<unknown> | unknown
    if (body && typeof body === 'object' && 'code' in body && 'data' in body) {
      const envelope = body as ApiEnvelope<unknown>
      if (envelope.code !== 0 && envelope.code !== 200) {
        return Promise.reject(new Error(envelope.msg || envelope.message || `接口错误 (${envelope.code})`))
      }
      response.data = envelope.data
    }
    return response
  },
  (error: AxiosError<{ msg?: string; message?: string }>) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout()
    }
    const message = error.response?.data?.msg || error.response?.data?.message || error.message || '网络请求失败'
    return Promise.reject(new Error(message))
  },
)
