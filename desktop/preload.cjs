const { contextBridge, ipcRenderer } = require('electron');
const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
contextBridge.exposeInMainWorld('wavecore', Object.freeze({
  getStatus: () => invoke('wavecore:getStatus'),
  pickAudioFiles: () => invoke('wavecore:pickAudioFiles'),
  getLocalLibraryFolder: () => invoke('wavecore:getLocalLibraryFolder'),
  pickLocalLibraryFolder: () => invoke('wavecore:pickLocalLibraryFolder'),
  scanLocalLibraryFolder: folderPath => invoke('wavecore:scanLocalLibraryFolder', folderPath),
  loadCue: (id, filePath, streamFromDisk = true) => invoke('wavecore:loadCue', id, filePath, streamFromDisk),
  unloadCue: id => invoke('wavecore:unloadCue', id),
  playCue: id => invoke('wavecore:playCue', id),
  pauseCue: id => invoke('wavecore:pauseCue', id),
  stopCue: id => invoke('wavecore:stopCue', id),
  seekCue: (id, seconds) => invoke('wavecore:seekCue', id, seconds),
  setCueGain: (id, gain) => invoke('wavecore:setCueGain', id, gain),
  fadeCue: (id, from, to, ms, startIfStopped = true) => invoke('wavecore:fadeCue', id, from, to, ms, startIfStopped),
  setCueLooping: (id, looping) => invoke('wavecore:setCueLooping', id, looping),
  setMasterGain: gain => invoke('wavecore:setMasterGain', gain),
  getCueStatus: id => invoke('wavecore:getCueStatus', id),
  stopAll: () => invoke('wavecore:stopAll')
}));
