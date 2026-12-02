import { join } from 'node:path'
import { app, BrowserWindow, Menu, shell } from 'electron'
import { backupDatabase, hasTables } from './backup'
import { appInfo, exportToFile, importFromFile, openBackupFolder, type DataContext } from './dataFiles'
import { openDb } from './db/client'
import { registerIpc } from './ipc'
import { buildMenu } from './menu'

// Keep development data separate from real data. STRIDE_USER_DATA overrides both.
if (process.env['STRIDE_USER_DATA']) {
  app.setPath('userData', process.env['STRIDE_USER_DATA'])
} else if (!app.isPackaged) {
  app.setPath('userData', `${app.getPath('userData')}-dev`)
}

function migrationsFolder(): string {
  // Packaged builds ship migrations as an extra resource (see electron-builder.yml).
  return app.isPackaged
    ? join(process.resourcesPath, 'drizzle')
    : join(app.getAppPath(), 'drizzle')
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Stride',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win.show())

  // Open external links in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  const dataDir = app.getPath('userData')
  const backupDir = join(dataDir, 'backups')
  const { db, sqlite, close } = openDb(join(dataDir, 'stride.db'), migrationsFolder(), {
    // Startup backup (design 8), taken before migrations so a bad one can be undone.
    beforeMigrate: (raw) => {
      if (!hasTables(raw)) return
      try {
        backupDatabase(raw, backupDir)
      } catch (error) {
        console.error('Startup backup failed:', error)
      }
    }
  })
  app.on('will-quit', close)

  const ctx: DataContext = { db, sqlite, dataDir, backupDir }
  registerIpc(db, {
    data: {
      export: async () => exportToFile(ctx, BrowserWindow.getFocusedWindow()),
      import: async () => importFromFile(ctx, BrowserWindow.getFocusedWindow()),
      openBackupFolder: () => openBackupFolder(ctx)
    },
    app: { info: async () => appInfo(ctx) }
  })
  Menu.setApplicationMenu(buildMenu(ctx))

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
