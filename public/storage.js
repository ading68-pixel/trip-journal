/**
 * 旅途手账 · 三模式协作存储层
 * 1. supabase — 免费云端数据库（静态部署 Vercel / GitHub Pages / Cloudflare Pages 后支持全网多人协作）
 * 2. server   — 本项目内置 Node.js 实时协作服务（SSE 毫秒级同步）
 * 3. local    — 本地浏览器存储（支持导出/导入与免服务器快照链接）
 */
(function () {
  const LOCAL_TRIPS_KEY = 'tripjournal_local_trips_v1';
  const CLOUD_CONFIG_KEY = 'tripjournal_cloud_config_v1';

  function generateClientId() {
    return 'c_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function getSavedCloudConfig() {
    const fileCfg = window.TRAVEL_PLANNER_CONFIG || {};
    if (fileCfg.supabaseUrl && fileCfg.supabaseAnonKey) {
      return {
        supabaseUrl: fileCfg.supabaseUrl.trim().replace(/\/+$/, ''),
        supabaseAnonKey: fileCfg.supabaseAnonKey.trim(),
        fromConfigFile: true
      };
    }
    try {
      const raw = localStorage.getItem(CLOUD_CONFIG_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.supabaseUrl && parsed.supabaseAnonKey) {
        return {
          supabaseUrl: parsed.supabaseUrl.trim().replace(/\/+$/, ''),
          supabaseAnonKey: parsed.supabaseAnonKey.trim(),
          fromConfigFile: false
        };
      }
    } catch {
      // ignore invalid storage
    }
    return null;
  }

  function saveCloudConfig(url, key) {
    const cleaned = {
      supabaseUrl: String(url || '').trim().replace(/\/+$/, ''),
      supabaseAnonKey: String(key || '').trim()
    };
    localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(cleaned));
    return cleaned;
  }

  function clearCloudConfig() {
    localStorage.removeItem(CLOUD_CONFIG_KEY);
  }

  // UTF-8 safe base64url helpers for server-free snapshot links
  function encodeTripSnapshot(trip) {
    const json = JSON.stringify(trip);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeTripSnapshot(encoded) {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  }

  class TripStorage {
    constructor() {
      this.mode = 'local'; // 'supabase' | 'server' | 'local'
      this.clientId = generateClientId();
      this.cloudConfig = null;
      this.eventSource = null;
      this.pollTimer = null;
      this.onlineCount = 1;
      this.listeners = {
        onRemoteUpdate: null,
        onRemoteDelete: null,
        onStatusChange: null
      };
      this.lastKnownTimestamps = new Map();
    }

    setListeners({ onRemoteUpdate, onRemoteDelete, onStatusChange }) {
      this.listeners.onRemoteUpdate = onRemoteUpdate || null;
      this.listeners.onRemoteDelete = onRemoteDelete || null;
      this.listeners.onStatusChange = onStatusChange || null;
    }

    cleanupConnections() {
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    }

    async init() {
      this.cleanupConnections();

      // 1. Check Supabase cloud config
      const cloudCfg = getSavedCloudConfig();
      if (cloudCfg) {
        try {
          await this._supabaseRequest(cloudCfg, '/rest/v1/trips?select=id&limit=1', { method: 'GET' });
          this.mode = 'supabase';
          this.cloudConfig = cloudCfg;
          this._startSupabasePolling();
          this._emitStatus();
          return this.mode;
        } catch (err) {
          console.warn('[Storage] Supabase connection failed, falling back:', err.message);
        }
      }

      // 2. Check built-in Node server API OR Cloudflare Pages Functions (/api/health)
      if (location.protocol === 'http:' || location.protocol === 'https:') {
        try {
          const res = await fetch('/api/health', { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok) {
              if (data.mode === 'cloudflare') {
                this.mode = 'cloudflare';
                this._startCloudflarePolling();
              } else {
                this.mode = 'server';
                this.onlineCount = Math.max(1, Number(data.onlineClients || 1));
                this._startServerSSE();
              }
              this._emitStatus();
              return this.mode;
            }
          }
        } catch {
          // Not running against server or Cloudflare Pages Functions
        }
      }

      // 3. Fallback to LocalStorage
      this.mode = 'local';
      this._emitStatus();
      return this.mode;
    }

    _emitStatus() {
      if (this.listeners.onStatusChange) {
        this.listeners.onStatusChange({
          mode: this.mode,
          onlineCount: this.onlineCount,
          cloudConfig: this.cloudConfig
        });
      }
    }

    // ---------- Cloudflare KV Polling ----------
    _startCloudflarePolling() {
      this.pollTimer = setInterval(async () => {
        if (document.hidden || this.mode !== 'cloudflare') return;
        try {
          const res = await fetch('/api/trips', { cache: 'no-store' });
          if (!res.ok) return;
          const data = await res.json();
          const list = Array.isArray(data.trips) ? data.trips : [];
          for (const trip of list) {
            const prevTs = this.lastKnownTimestamps.get(trip.id);
            const currTs = trip.updatedAt || '';
            if (prevTs && currTs && currTs > prevTs) {
              this.lastKnownTimestamps.set(trip.id, currTs);
              if (this.listeners.onRemoteUpdate) {
                this.listeners.onRemoteUpdate(trip, trip.updatedBy || '旅伴');
              }
            } else if (!prevTs && currTs) {
              this.lastKnownTimestamps.set(trip.id, currTs);
              if (this.listeners.onRemoteUpdate) {
                this.listeners.onRemoteUpdate(trip, trip.updatedBy || '旅伴');
              }
            }
          }
        } catch {
          // Silent retry on next tick
        }
      }, 6000);
    }

    // ---------- Built-in Server SSE ----------
    _startServerSSE() {
      try {
        const es = new EventSource('/api/events');
        this.eventSource = es;

        es.addEventListener('presence', (evt) => {
          try {
            const data = JSON.parse(evt.data);
            this.onlineCount = Math.max(1, Number(data.count || 1));
            this._emitStatus();
          } catch {
            // ignore
          }
        });

        es.addEventListener('trip-updated', (evt) => {
          try {
            const data = JSON.parse(evt.data);
            if (data.clientId === this.clientId) return;
            if (data.trip && this.listeners.onRemoteUpdate) {
              this.listeners.onRemoteUpdate(data.trip, data.editor || data.trip.updatedBy || '旅伴');
            }
          } catch {
            // ignore
          }
        });

        es.addEventListener('trip-deleted', (evt) => {
          try {
            const data = JSON.parse(evt.data);
            if (data.clientId === this.clientId) return;
            if (data.tripId && this.listeners.onRemoteDelete) {
              this.listeners.onRemoteDelete(data.tripId);
            }
          } catch {
            // ignore
          }
        });
      } catch (err) {
        console.warn('[SSE] Unable to subscribe:', err);
      }
    }

    // ---------- Supabase Cloud Helpers ----------
    async _supabaseRequest(cfg, path, options = {}) {
      const headers = {
        apikey: cfg.supabaseAnonKey,
        'Content-Type': 'application/json',
        ...(options.headers || {})
      };
      // Only attach Bearer JWT header for legacy eyJ... anon keys (new sb_publishable_ keys only use apikey)
      if (cfg.supabaseAnonKey.startsWith('eyJ')) {
        headers.Authorization = `Bearer ${cfg.supabaseAnonKey}`;
      }
      const res = await fetch(`${cfg.supabaseUrl}${path}`, {
        ...options,
        headers
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Supabase HTTP ${res.status}: ${text}`);
      }
      if (res.status === 204) return null;
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    }

    _startSupabasePolling() {
      this.pollTimer = setInterval(async () => {
        if (document.hidden || this.mode !== 'supabase' || !this.cloudConfig) return;
        try {
          const rows = await this._supabaseRequest(
            this.cloudConfig,
            '/rest/v1/trips?select=id,data,updated_at,updated_by&order=updated_at.desc'
          );
          if (!Array.isArray(rows)) return;
          for (const row of rows) {
            const prevTs = this.lastKnownTimestamps.get(row.id);
            const currTs = row.updated_at || '';
            if (prevTs && currTs && currTs > prevTs && row.data) {
              this.lastKnownTimestamps.set(row.id, currTs);
              if (this.listeners.onRemoteUpdate) {
                this.listeners.onRemoteUpdate(
                  { ...row.data, id: row.id, updatedAt: currTs, updatedBy: row.updated_by || row.data.updatedBy },
                  row.updated_by || '旅伴'
                );
              }
            } else if (!prevTs && currTs) {
              this.lastKnownTimestamps.set(row.id, currTs);
            }
          }
        } catch {
          // Silent retry on next tick
        }
      }, 6000);
    }

    // ---------- CRUD Operations ----------
    async listTrips() {
      if (this.mode === 'supabase' && this.cloudConfig) {
        const rows = await this._supabaseRequest(
          this.cloudConfig,
          '/rest/v1/trips?select=id,data,updated_at,updated_by&order=updated_at.desc'
        );
        const list = (rows || [])
          .filter((r) => r && r.data)
          .map((r) => {
            this.lastKnownTimestamps.set(r.id, r.updated_at);
            return {
              ...r.data,
              id: r.id,
              updatedAt: r.updated_at || r.data.updatedAt,
              updatedBy: r.updated_by || r.data.updatedBy || '旅伴'
            };
          });
        return list;
      }

      if (this.mode === 'server' || this.mode === 'cloudflare') {
        const res = await fetch('/api/trips', { cache: 'no-store' });
        if (!res.ok) throw new Error('无法加载服务器行程列表');
        const data = await res.json();
        const list = Array.isArray(data.trips) ? data.trips : [];
        if (this.mode === 'cloudflare') {
          for (const t of list) {
            if (t && t.id && t.updatedAt) {
              this.lastKnownTimestamps.set(t.id, t.updatedAt);
            }
          }
        }
        return list;
      }

      return this._readLocalTrips();
    }

    async saveTrip(trip, editor = '旅伴') {
      const now = new Date().toISOString();
      const prepared = {
        ...trip,
        updatedAt: now,
        updatedBy: editor
      };

      if (this.mode === 'supabase' && this.cloudConfig) {
        const payload = [{
          id: prepared.id,
          data: prepared,
          updated_at: now,
          updated_by: editor
        }];
        await this._supabaseRequest(this.cloudConfig, '/rest/v1/trips?on_conflict=id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(payload)
        });
        this.lastKnownTimestamps.set(prepared.id, now);
        return prepared;
      }

      if (this.mode === 'server' || this.mode === 'cloudflare') {
        const res = await fetch(`/api/trips/${encodeURIComponent(prepared.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trip: prepared,
            editor,
            clientId: this.clientId
          })
        });
        if (!res.ok) throw new Error('保存行程到云端失败');
        const data = await res.json();
        const saved = data.trip || prepared;
        if (this.mode === 'cloudflare' && saved.updatedAt) {
          this.lastKnownTimestamps.set(saved.id, saved.updatedAt);
        }
        return saved;
      }

      const list = this._readLocalTrips();
      const idx = list.findIndex((t) => t.id === prepared.id);
      if (idx >= 0) {
        list[idx] = prepared;
      } else {
        list.unshift(prepared);
      }
      this._writeLocalTrips(list);
      return prepared;
    }

    async deleteTrip(tripId) {
      if (this.mode === 'supabase' && this.cloudConfig) {
        await this._supabaseRequest(
          this.cloudConfig,
          `/rest/v1/trips?id=eq.${encodeURIComponent(tripId)}`,
          { method: 'DELETE' }
        );
        this.lastKnownTimestamps.delete(tripId);
        return;
      }

      if (this.mode === 'server' || this.mode === 'cloudflare') {
        const res = await fetch(
          `/api/trips/${encodeURIComponent(tripId)}?clientId=${encodeURIComponent(this.clientId)}`,
          { method: 'DELETE' }
        );
        if (!res.ok) throw new Error('删除行程失败');
        this.lastKnownTimestamps.delete(tripId);
        return;
      }

      const list = this._readLocalTrips().filter((t) => t.id !== tripId);
      this._writeLocalTrips(list);
    }

    _readLocalTrips() {
      try {
        const raw = localStorage.getItem(LOCAL_TRIPS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    _writeLocalTrips(trips) {
      localStorage.setItem(LOCAL_TRIPS_KEY, JSON.stringify(trips));
    }

    async connectSupabase(url, key, currentTripsToUpload = []) {
      const cfg = {
        supabaseUrl: String(url || '').trim().replace(/\/+$/, ''),
        supabaseAnonKey: String(key || '').trim()
      };
      if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
        throw new Error('请完整填写 Supabase Project URL 和 Anon Key');
      }

      // Test connection first
      await this._supabaseRequest(cfg, '/rest/v1/trips?select=id&limit=1', { method: 'GET' });
      saveCloudConfig(cfg.supabaseUrl, cfg.supabaseAnonKey);

      this.cleanupConnections();
      this.mode = 'supabase';
      this.cloudConfig = { ...cfg, fromConfigFile: false };

      // Check if cloud is empty; if so, push current local trips so user doesn't lose data
      const existing = await this.listTrips();
      if (existing.length === 0 && currentTripsToUpload.length > 0) {
        for (const t of currentTripsToUpload) {
          await this.saveTrip(t, t.updatedBy || '旅伴');
        }
      }

      this._startSupabasePolling();
      this._emitStatus();
    }

    async disconnectSupabase() {
      clearCloudConfig();
      this.cloudConfig = null;
      await this.init();
    }
  }

  window.TripStorage = TripStorage;
  window.TripShareCodec = {
    encodeTripSnapshot,
    decodeTripSnapshot,
    getSavedCloudConfig
  };
})();
