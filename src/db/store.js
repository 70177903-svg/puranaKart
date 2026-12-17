const fs = require('fs');
const path = require('path');
const config = require('../config');
const { createSeedData } = require('../seed/seedData');

class JsonStore {
  constructor(filePath = config.DATA_FILE) {
    this.filePath = filePath;
    this.ensureInitialized();
  }

  ensureInitialized() {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.filePath)) {
      const seeded = createSeedData();
      this.write(seeded);
    }
  }

  read() {
    this.ensureInitialized();
    const raw = fs.readFileSync(this.filePath, 'utf8');
    return JSON.parse(raw);
  }

  write(data) {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    data.meta = data.meta || {};
    data.meta.updatedAt = new Date().toISOString();
    const tempFile = `${this.filePath}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tempFile, this.filePath);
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
