/// <reference types="vite/client" />

interface Window {
  electronAPI: {
    captureScreen: () => Promise<{ base64: string | null; path: string } | null>;
    getScreenSources: () => Promise<Array<{ id: string; name: string; thumbnail: string; appIcon: string | null; type: 'screen' | 'window' }>>;
    captureScreenSource: (sourceId: string) => Promise<{ base64: string | null; path: string } | null>;
    openPath: (path: string) => void;
    togglePanel: () => void;
    setWindowSize: (width: number, height: number) => void;
    dragWindow: (deltaX: number, deltaY: number) => void;
    onShortcutTriggered: (callback: () => void) => () => void;
    onVoiceShortcutTriggered: (callback: () => void) => () => void;
  };
}
