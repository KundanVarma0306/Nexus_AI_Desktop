import { app, BrowserWindow, ipcMain, globalShortcut, desktopCapturer, screen } from 'electron';
import * as path from 'path';
import * as fs from 'fs';

let bubbleWindow: BrowserWindow | null = null;
let panelWindow: BrowserWindow | null = null;

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

function createWindows() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;

  // 1. Create Floating Bubble Window
  bubbleWindow = new BrowserWindow({
    width: 80,
    height: 80,
    x: screenWidth - 100,
    y: screenHeight - 120,
    type: 'panel',
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = 'http://localhost:5173';
  const prodPath = path.join(__dirname, '../renderer/index.html');

  if (isDev) {
    bubbleWindow.loadURL(`${devUrl}?window=bubble`);
  } else {
    bubbleWindow.loadFile(prodPath, { query: { window: 'bubble' } });
  }

  // 2. Create Chat Panel Window
  panelWindow = new BrowserWindow({
    width: 400,
    height: 700,
    x: screenWidth - 490,
    y: screenHeight - 740,
    type: 'panel',
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    show: false, // hidden initially
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    panelWindow.loadURL(`${devUrl}?window=panel`);
  } else {
    panelWindow.loadFile(prodPath, { query: { window: 'panel' } });
  }

  // Handle panel window blur to auto-hide if needed (optional startup-grade feature)
  // panelWindow.on('blur', () => {
  //   if (panelWindow) panelWindow.hide();
  // });

  panelWindow.on('closed', () => {
    panelWindow = null;
  });

  bubbleWindow.on('closed', () => {
    bubbleWindow = null;
    if (panelWindow) {
      panelWindow.close();
    }
  });
}

function togglePanel() {
  if (!panelWindow) return;
  if (panelWindow.isVisible()) {
    panelWindow.hide();
  } else {
    panelWindow.show();
    panelWindow.focus();
  }
}

app.whenReady().then(() => {
  createWindows();

  // Register Global Keyboard Shortcut (Cmd+Shift+Space to toggle panel)
  const toggleShortcut = 'CommandOrControl+Shift+Space';
  const registeredToggle = globalShortcut.register(toggleShortcut, () => {
    togglePanel();
    if (panelWindow) {
      panelWindow.webContents.send('shortcut-triggered');
    }
  });

  if (!registeredToggle) {
    console.warn(`Shortcut registration failed: ${toggleShortcut}`);
  }

  // Register Global Keyboard Shortcut (Cmd+Shift+V for Voice)
  const voiceShortcut = 'CommandOrControl+Shift+V';
  const registeredVoice = globalShortcut.register(voiceShortcut, () => {
    if (panelWindow) {
      if (!panelWindow.isVisible()) {
        panelWindow.show();
      }
      panelWindow.focus();
      panelWindow.webContents.send('voice-shortcut-triggered');
    }
  });

  if (!registeredVoice) {
    console.warn(`Voice shortcut registration failed: ${voiceShortcut}`);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindows();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// IPC Communication
ipcMain.on('toggle-panel', () => {
  togglePanel();
});

ipcMain.on('set-window-size', (event, width: number, height: number) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    win.setSize(width, height);
  }
});

ipcMain.on('drag-window', (event, deltaX: number, deltaY: number) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) {
    const [x, y] = win.getPosition();
    win.setPosition(Math.round(x + deltaX), Math.round(y + deltaY));
  }
});

// Capture Screen IPC Handler
ipcMain.handle('capture-screen', async () => {
  const tempDir = path.join(app.getPath('userData'), 'temp');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  const tempPath = path.join(tempDir, `screenshot-${Date.now()}.png`);

  if (process.platform === 'darwin') {
    try {
      console.log('Attempting native macOS screencapture...');
      const { exec } = require('child_process');
      const { promisify } = require('util');
      const execPromise = promisify(exec);
      
      await execPromise(`screencapture -x "${tempPath}"`);
      if (fs.existsSync(tempPath)) {
        const imgBuffer = fs.readFileSync(tempPath);
        const base64 = imgBuffer.toString('base64');
        fs.unlinkSync(tempPath);
        console.log('Native screen capture successful.');
        return `data:image/png;base64,${base64}`;
      }
    } catch (err) {
      console.warn('Native macOS screencapture failed, falling back to desktopCapturer:', err);
    }
  }

  try {
    console.log('Attempting desktopCapturer screen capture...');
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 1280, height: 720 },
    });

    if (sources.length === 0) {
      throw new Error('No screen sources found for capture.');
    }

    const primarySource = sources[0];
    const imageBase64 = primarySource.thumbnail.toDataURL();
    console.log('desktopCapturer screen capture successful.');
    return imageBase64;
  } catch (error) {
    console.error('Error during screen capture:', error);
    return null;
  }
});
