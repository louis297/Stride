import type { StrideApi } from '../shared/api'

declare global {
  interface Window {
    api: StrideApi
  }
}
