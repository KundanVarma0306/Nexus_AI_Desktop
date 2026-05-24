import { app, BrowserWindow, ipcMain, globalShortcut, desktopCapturer, screen, session, shell, systemPreferences, dialog } from 'electron';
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
    width: 128,
    height: 128,
    x: screenWidth - 148,
    y: screenHeight - 168,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    show: false, // hidden initially to prevent white background rendering artifacts
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  bubbleWindow.once('ready-to-show', () => {
    bubbleWindow?.show();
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
    minWidth: 320,
    minHeight: 450,
    x: screenWidth - 490,
    y: screenHeight - 740,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: true,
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
    panelWindow.webContents.openDevTools({ mode: 'detach' });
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
  // Grant microphone, camera, and display capture permissions to the renderer
  session.defaultSession.setPermissionRequestHandler((_webContents, permission: string, callback: (approved: boolean) => void) => {
    const allowed = ['media', 'audio', 'video', 'display-capture', 'screen'];
    callback(allowed.includes(permission));
  });

  session.defaultSession.setPermissionCheckHandler((_webContents, permission: string, _origin: string) => {
    return true;
  });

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
  const desktopDir = app.getPath('desktop');
  const screenshotName = `Nexus_Screenshot_${Date.now()}.png`;
  const savePath = path.join(desktopDir, screenshotName);

  // 1. Check macOS Screen Recording Permission
  if (process.platform === 'darwin') {
    const status = systemPreferences.getMediaAccessStatus('screen');
    console.log(`Screen Recording Permission Status: ${status}`);
    if (status === 'denied' || status === 'restricted') {
      const { response } = await dialog.showMessageBox({
        type: 'warning',
        title: 'Screen Recording Permission Required',
        message: 'NexusAI Desktop requires Screen Recording permission to capture active applications and on-screen content.',
        detail: 'Please enable Screen Recording for NexusAI Desktop in System Settings > Privacy & Security > Screen Recording, then restart the application.',
        buttons: ['Open System Settings', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
      });
      if (response === 0) {
        shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
      }
      return {
        base64: null,
        path: savePath
      };
    }
  }

  let finalBase64: string | null = null;
  const helperPath = path.join(app.getAppPath(), 'electron/screenshot_helper');

  // 3. Detect the active display where the user's cursor is
  const cursorPoint = screen.getCursorScreenPoint();
  const activeDisplay = screen.getDisplayNearestPoint(cursorPoint);
  const displayIdStr = String(activeDisplay.id);

  if (process.platform === 'darwin' && fs.existsSync(helperPath)) {
    try {
      console.log(`Attempting native macOS ScreenCaptureKit capture of display ${displayIdStr} via helper...`);
      const { execFile } = require('child_process');
      const { promisify } = require('util');
      const execFilePromise = promisify(execFile);
      
      try {
        fs.chmodSync(helperPath, '755');
      } catch (chmodErr) {
        // ignore
      }

      // Pass the display ID to capture the active monitor
      await execFilePromise(helperPath, [savePath, displayIdStr]);
      
      if (fs.existsSync(savePath)) {
        const imgBuffer = fs.readFileSync(savePath);
        finalBase64 = `data:image/png;base64,${imgBuffer.toString('base64')}`;
        console.log('ScreenCaptureKit native screen capture successful.');
      }
    } catch (err) {
      console.warn('ScreenCaptureKit screen capture failed, falling back to desktopCapturer:', err);
    }
  }

  // Fallback to desktopCapturer if native screencapture was not used or failed
  if (!finalBase64) {
    try {
      console.log(`Attempting desktopCapturer screen capture for display ${displayIdStr}...`);
      
      // Determine appropriate thumbnail width and height matching active display size
      const { width, height } = activeDisplay.size;
      
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: width || 1920, height: height || 1080 },
      });

      if (sources.length > 0) {
        // Find screen source matching the active display ID
        const activeSource = sources.find(src => src.display_id === displayIdStr) || sources[0];
        const dataUrl = activeSource.thumbnail.toDataURL();
        finalBase64 = dataUrl;

        // Save buffer copy to desktop
        const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
        fs.writeFileSync(savePath, base64Data, 'base64');
        console.log('desktopCapturer screen capture successful and saved to Desktop.');
      } else {
        throw new Error('No screen sources found for capture.');
      }
    } catch (error) {
      console.error('Error during screen capture fallback:', error);
    }
  }

  // Return both the base64 string and file path to the client
  return {
    base64: finalBase64,
    path: savePath
  };
});

// Get Screen Sources IPC Handler
ipcMain.handle('get-screen-sources', async () => {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['window', 'screen'],
      thumbnailSize: { width: 400, height: 250 },
      fetchWindowIcons: true
    });
    
    return sources.map(src => ({
      id: src.id,
      name: src.name,
      thumbnail: src.thumbnail.toDataURL(),
      appIcon: src.appIcon ? src.appIcon.toDataURL() : null,
      type: src.id.startsWith('screen') ? 'screen' : 'window'
    }));
  } catch (error) {
    console.error('Error fetching screen sources:', error);
    return [];
  }
});

// Capture Screen Source IPC Handler
ipcMain.handle('capture-screen-source', async (event, sourceId: string) => {
  const desktopDir = app.getPath('desktop');
  const screenshotName = `Nexus_Screenshot_${Date.now()}.png`;
  const savePath = path.join(desktopDir, screenshotName);

  let finalBase64: string | null = null;

  try {
    console.log(`Attempting desktopCapturer source capture for sourceId: ${sourceId}...`);
    const sources = await desktopCapturer.getSources({
      types: sourceId.startsWith('screen') ? ['screen'] : ['window'],
      thumbnailSize: { width: 1920, height: 1080 },
    });

    const source = sources.find(src => src.id === sourceId);
    if (source) {
      const dataUrl = source.thumbnail.toDataURL();
      finalBase64 = dataUrl;

      // Save buffer copy to desktop
      const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
      fs.writeFileSync(savePath, base64Data, 'base64');
      console.log('desktopCapturer source capture successful and saved to Desktop.');
    } else {
      throw new Error(`Source ${sourceId} not found.`);
    }
  } catch (error) {
    console.error('Error during screen capture source:', error);
  }

  // Return both the base64 string and file path to the client
  return {
    base64: finalBase64,
    path: savePath
  };
});

// Open File Path IPC Handler
ipcMain.on('open-path', (event, filePath: string) => {
  try {
    if (filePath && fs.existsSync(filePath)) {
      shell.openPath(filePath);
    }
  } catch (err) {
    console.error('Failed to open path natively:', err);
  }
});

