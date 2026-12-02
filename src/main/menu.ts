import { app, BrowserWindow, dialog, Menu, type MenuItemConstructorOptions } from 'electron'
import { exportToFile, importFromFile, openBackupFolder, summary, type DataContext } from './dataFiles'

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** Run a menu action, reporting failures in a native error box. */
function guarded(title: string, action: (win: BrowserWindow | null) => Promise<void>) {
  return () => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
    action(win).catch((error: unknown) => dialog.showErrorBox(title, errorMessage(error)))
  }
}

/** Application menu (design 8: "Export JSON" / "Import JSON"). Hidden until Alt on Windows/Linux. */
export function buildMenu(ctx: DataContext): Menu {
  const isMac = process.platform === 'darwin'
  const file: MenuItemConstructorOptions = {
    label: 'File',
    submenu: [
      {
        label: 'Export JSON…',
        accelerator: 'CmdOrCtrl+Shift+E',
        click: guarded('Export failed', async (win) => {
          const result = await exportToFile(ctx, win)
          if (result) {
            await dialog.showMessageBox({ type: 'info', message: summary('export', result.counts), detail: result.path })
          }
        })
      },
      {
        label: 'Import JSON…',
        click: guarded('Import failed', async (win) => {
          const result = await importFromFile(ctx, win)
          if (result) win?.webContents.reload()
        })
      },
      { type: 'separator' },
      { label: 'Open Backups Folder', click: guarded('Could not open folder', () => openBackupFolder(ctx)) },
      { type: 'separator' },
      isMac ? { role: 'close' } : { role: 'quit' }
    ]
  }
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' } as MenuItemConstructorOptions] : []),
    file,
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' } as MenuItemConstructorOptions]),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    { role: 'windowMenu' }
  ]
  return Menu.buildFromTemplate(template)
}
