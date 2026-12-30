'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (fn) => ipcRenderer.on(channel, (_e, value) => fn(value));

contextBridge.exposeInMainWorld('widget', {
  getState: () => ipcRenderer.invoke('state'),
  dispatch: (action) => ipcRenderer.invoke('dispatch', action),
  setAutostart: (on) => ipcRenderer.invoke('autostart', on),
  setIcon: (name, png) => ipcRenderer.invoke('icon', name, png),
  onIcon: listen('icon'),
  copy: (text) => ipcRenderer.send('copy', text),
  hidePanel: () => ipcRenderer.send('hide-panel'),
  dragBubble: (phase) => ipcRenderer.send('bubble-drag', phase),
  onState: listen('state'),
  onRinging: listen('ringing'),
  onTheme: listen('theme'),
  onPlay: listen('play'),
  effect: (run, phase) => ipcRenderer.send('effect', run, phase),
  onShowReminders: listen('show-reminders'),
});
