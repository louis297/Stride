import { contextBridge, ipcRenderer } from 'electron'
import { API_METHODS, channelName, type StrideApi } from '@shared/api'

// Build `window.api` from the shared method list: api.<ns>.<method>(...args)
// invokes the IPC channel "<ns>:<method>".
const api: Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>> = {}
for (const [ns, methods] of Object.entries(API_METHODS)) {
  api[ns] = {}
  for (const method of methods) {
    api[ns][method] = (...args) => ipcRenderer.invoke(channelName(ns, method), ...args)
  }
}

contextBridge.exposeInMainWorld('api', api as unknown as StrideApi)
