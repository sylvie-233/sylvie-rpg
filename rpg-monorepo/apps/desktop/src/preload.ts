import { contextBridge, ipcRenderer } from 'electron';

/**
 * 暴露给渲染进程的最小桌面能力：存档读写与版本信息。
 * 不开放任意文件系统、进程或网络能力。
 */
contextBridge.exposeInMainWorld('rpgDesktop', {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  readSave: (slot: number): Promise<string | null> =>
    ipcRenderer.invoke('save:read', slot) as Promise<string | null>,
  writeSave: (slot: number, data: string): Promise<boolean> =>
    ipcRenderer.invoke('save:write', slot, data) as Promise<boolean>,
  deleteSave: (slot: number): Promise<boolean> =>
    ipcRenderer.invoke('save:delete', slot) as Promise<boolean>,
});
