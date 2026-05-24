import { contextBridge, ipcRenderer } from 'electron';

// Expose safe APIs to the React renderer
contextBridge.exposeInMainWorld('electronAPI', {
  captureScreen: () => ipcRenderer.invoke('capture-screen'),
  getScreenSources: () => ipcRenderer.invoke('get-screen-sources'),
  captureScreenSource: (sourceId: string) => ipcRenderer.invoke('capture-screen-source', sourceId),
  openPath: (path: string) => ipcRenderer.send('open-path', path),
  togglePanel: () => ipcRenderer.send('toggle-panel'),
  setWindowSize: (width: number, height: number) => ipcRenderer.send('set-window-size', width, height),
  dragWindow: (deltaX: number, deltaY: number) => ipcRenderer.send('drag-window', deltaX, deltaY),
  onShortcutTriggered: (callback: () => void) => {
    const subscription = () => callback();
    ipcRenderer.on('shortcut-triggered', subscription);
    return () => {
      ipcRenderer.removeListener('shortcut-triggered', subscription);
    };
  },
  onVoiceShortcutTriggered: (callback: () => void) => {
    const subscription = () => callback();
    ipcRenderer.on('voice-shortcut-triggered', subscription);
    return () => {
      ipcRenderer.removeListener('voice-shortcut-triggered', subscription);
    };
  }
});
