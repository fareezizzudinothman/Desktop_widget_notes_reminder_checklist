'use strict';
// JSON persistence: debounced, atomic (temp file + rename), with one backup.
const fs = require('node:fs');
const path = require('node:path');
const { normalize } = require('./actions');

class Store {
  constructor(file, { delay = 300, onError = console.error } = {}) {
    this.file = file;
    this.delay = delay;
    this.onError = onError;
    this.timer = null;
    this.state = this.load();
  }

  load() {
    for (const file of [this.file, `${this.file}.bak`]) {
      let text;
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch (err) {
        if (err.code === 'ENOENT') continue;
        throw err; // Unreadable is not empty: never start blank and overwrite real notes.
      }
      try {
        const raw = JSON.parse(text);
        if (!raw || typeof raw !== 'object') throw new Error('not an object');
        return normalize(raw);
      } catch {
        // Keep the damaged file for manual recovery, then try the backup.
        fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`);
        fs.rmSync(file);
      }
    }
    return normalize(null);
  }

  set(state) {
    if (state === this.state) return;
    this.state = state;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delay);
  }

  flush() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    const tmp = `${this.file}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2));
      if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.bak`);
      fs.renameSync(tmp, this.file);
    } catch (err) {
      this.onError(err);
      // Antivirus or sync tools can lock the file briefly, so try again.
      this.timer = setTimeout(() => this.flush(), 2000);
      this.timer.unref?.();
    }
  }
}

module.exports = { Store };
