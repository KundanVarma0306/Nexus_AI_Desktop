/// <reference types="vite/client" />

interface Window {
  electronAPI: {
    captureScreen: () => Promise<string | null>;
    togglePanel: () => void;
    setWindowSize: (width: number, height: number) => void;
    dragWindow: (deltaX: number, deltaY: number) => void;
    onShortcutTriggered: (callback: () => void) => () => void;
    onVoiceShortcutTriggered: (callback: () => void) => () => void;
  };
}
