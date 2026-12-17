const fs = require('fs');
const path = require('path');
const config = require('../config');
const { createSeedData } = require('../seed/seedData');

class JsonStore {
  constructor(filePath = config.DATA_FILE) {
    this.filePath = filePath;
    this.memoryData = null;
    this.ensureInitialized();
  }

  loadInitialData() {
    const bundledSeedPath = path.join(__dirname, '..', '..', 'data', 'db.json');
    if (this.filePath !== bundledSeedPath && fs.existsSync(bundledSeedPath)) {
      try {
        return JSON.parse(fs.readFileSync(bundledSeedPath, 'utf8'));
      } catch {
        // Fall through to pure JS seed data
      }
    }
    return createSeedData();
  }

  ensureInitialized() {
    if (this.memoryData && !fs.existsSync(this.filePath)) {
      return;
    }
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (!fs.existsSync(this.filePath)) {
        const seeded = this.loadInitialData();
        this.write(seeded);
      }
    } catch {
      if (!this.memoryData) {
        this.memoryData = this.loadInitialData();
      }
    }
  }

  read() {
    this.ensureInitialized();
    if (this.memoryData && !fs.existsSync(this.filePath)) {
      return JSON.parse(JSON.stringify(this.memoryData));
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return JSON.parse(raw);
    } catch {
      if (!this.memoryData) {
        this.memoryData = this.loadInitialData();
      }
      return JSON.parse(JSON.stringify(this.memoryData));
    }
  }

  write(data) {
    data.meta = data.meta || {};
    data.meta.updatedAt = new Date().toISOString();
    this.memoryData = JSON.parse(JSON.stringify(data));
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tempFile = `${this.filePath}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tempFile, this.filePath);
    } catch {
      // Keep in-memory state if filesystem is read-only
    }
    return data;
  }

  update(mutator) {
    const data = this.read();
    const result = mutator(data);
    this.write(data);
    return result;
  }
}

module.exports = { JsonStore };
