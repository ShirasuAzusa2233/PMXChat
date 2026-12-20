// Electron 预加载脚本（CommonJS）：只向页面暴露只读的桌面环境信息，不开放任何 Node 能力
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('pmxDesktop', {
  isElectron: true,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
});