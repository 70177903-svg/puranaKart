const config = require('../config');

/**
 * Zero-dependency Neon Serverless Postgres HTTP client.
 * Uses Neon's official HTTPS /sql endpoint for instant cold starts on Vercel.
 */
class NeonClient {
  constructor(connectionString = config.DATABASE_URL || config.DATABASE_URL_UNPOOLED) {
    this.connectionString = connectionString;
    this.endpoint = null;
    if (connectionString) {
      const parsed = new URL(connectionString);
      this.endpoint = `https://${parsed.hostname}/sql`;
    }
  }

  isConfigured() {
    return Boolean(this.connectionString && this.endpoint);
  }

  async query(sqlText, params = [], opts = {}) {
    if (!this.isConfigured()) {
      throw new Error('DATABASE_URL is not configured.');
    }

    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Neon-Connection-String': this.connectionString,
      },
      body: JSON.stringify({
        query: sqlText,
        params,
      }),
    });

    const text = await res.text();
    let payload = null;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }

    if (!res.ok) {
      const errMsg = (payload && (payload.message || payload.error)) || text || `HTTP ${res.status}`;
      const err = new Error(`Neon query failed: ${errMsg}`);
      err.code = payload && payload.code;
      err.detail = payload && payload.detail;
      err.status = res.status;
      if (!opts.silent) {
        console.error('[Neon]', err.message);
      }
      throw err;
    }

    return {
      rows: (payload && payload.rows) || [],
      rowCount: (payload && payload.rowCount) || 0,
      fields: (payload && payload.fields) || [],
      command: (payload && payload.command) || '',
    };
  }

  async queryOne(sqlText, params = []) {
    const res = await this.query(sqlText, params);
    return res.rows[0] || null;
  }

  async healthCheck() {
    if (!this.isConfigured()) {
      return { connected: false, error: 'DATABASE_URL missing' };
    }
    try {
      const row = await this.queryOne(
        'SELECT current_database() AS db, now() AS server_time'
      );
      return { connected: true, database: row.db, serverTime: row.server_time };
    } catch (err) {
      return { connected: false, error: err.message };
    }
  }
}

let sharedClient = null;
function getDb() {
  if (!sharedClient) {
    sharedClient = new NeonClient();
  }
  return sharedClient;
}

module.exports = { NeonClient, getDb };
