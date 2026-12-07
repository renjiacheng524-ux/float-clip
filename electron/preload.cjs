const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('floatClip', {
  isElectron: true,
  getInitialData: () => ipcRenderer.invoke('clipboard:get-initial'),
  copyItem: (item) => ipcRenderer.invoke('clipboard:copy-item', item),
  copyText: (text) => ipcRenderer.invoke('clipboard:copy-text', text),
  createSnippet: (payload) => ipcRenderer.invoke('clipboard:create-snippet', payload),
  pasteItem: (item) => ipcRenderer.invoke('clipboard:paste-item', item),
  togglePin: (id) => ipcRenderer.invoke('clipboard:toggle-pin', id),
  deleteItem: (id) => ipcRenderer.invoke('clipboard:delete-item', id),
  clearUnpinned: () => ipcRenderer.invoke('clipboard:clear-unpinned'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  setInteractive: (interactive) => ipcRenderer.send('window:set-interactive', interactive),
  focusWindow: () => ipcRenderer.send('window:focus'),
  dragStart: () => ipcRenderer.send('window:drag-start'),
  dragMove: () => ipcRenderer.send('window:drag-move'),
  dragEnd: () => ipcRenderer.send('window:drag-end'),
  snapTopCenter: () => ipcRenderer.send('window:snap-top-center'),
  startOcrSnip: () => ipcRenderer.invoke('ocr:start-snip'),
  getSnipData: () => ipcRenderer.invoke('ocr:get-snip-data'),
  captureOcrRect: (rect) => ipcRenderer.invoke('ocr:capture-rect', rect),
  cancelOcrSnip: () => ipcRenderer.invoke('ocr:cancel'),
  runAiProcess: (payload) => ipcRenderer.invoke('ai:process', payload),
  onNewClip: (cb) => subscribe('clipboard:new-item', cb),
  onToggleExpanded: (cb) => subscribe('window:toggle-expanded', cb),
  onBlurred: (cb) => subscribe('window:blurred', cb),
  onForceRest: (cb) => subscribe('window:force-rest', cb),
  onOcrCompleted: (cb) => subscribe('ocr:completed', cb),
});
