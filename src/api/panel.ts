// ================================================================
// src/api/panel.ts  – 3X-UI Panel API client
// ================================================================
import axios, { AxiosInstance, AxiosError } from 'axios';
import { config } from '../config';
import { logger } from '../utils/logger';
import type {
  PanelLoginResponse, PanelInbound, PanelClient,
  PanelClientStat,
} from '../types';

class PanelApiClient {
  private client: AxiosInstance;
  private sessionCookie: string | null = null;
  private lastLogin: Date | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: config.panel.url,
      timeout: 30_000,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    });

    // Add Bearer token if available
    if (config.panel.apiToken) {
      this.client.defaults.headers.common['Authorization'] = `Bearer ${config.panel.apiToken}`;
    }

    // Request interceptor – attach session cookie
    this.client.interceptors.request.use(req => {
      if (this.sessionCookie && !config.panel.apiToken) {
        req.headers['Cookie'] = this.sessionCookie;
      }
      return req;
    });

    // Response interceptor – handle 401
    this.client.interceptors.response.use(
      res => res,
      async (err: AxiosError) => {
        if (err.response?.status === 401 && !config.panel.apiToken) {
          logger.warn('[Panel] Session expired, re-authenticating...');
          await this.login();
          return this.client.request(err.config!);
        }
        throw err;
      },
    );
  }

  async login(): Promise<void> {
    try {
      const res = await this.client.post<PanelLoginResponse>(
        '/login',
        {
          username: config.panel.username,
          password: config.panel.password,
        },
        { withCredentials: true },
      );

      if (!res.data.success) {
        throw new Error(`Panel login failed: ${res.data.msg}`);
      }

      // Extract Set-Cookie
      const setCookie = res.headers['set-cookie'];
      if (setCookie) {
        this.sessionCookie = setCookie.map(c => c.split(';')[0]).join('; ');
      }
      this.lastLogin = new Date();
      logger.info('[Panel] Authenticated successfully');
    } catch (err) {
      logger.error('[Panel] Authentication failed', { err });
      throw err;
    }
  }

  private async ensureAuth(): Promise<void> {
    if (config.panel.apiToken) return; // Bearer token handles auth
    const now = new Date();
    // Re-login every 30 minutes or if no session
    if (!this.sessionCookie || !this.lastLogin ||
        (now.getTime() - this.lastLogin.getTime()) > 30 * 60 * 1000) {
      await this.login();
    }
  }

  // ── Inbounds ──────────────────────────────────────────────

  async getInbounds(): Promise<PanelInbound[]> {
    await this.ensureAuth();
    const res = await this.client.get('/panel/api/inbounds/list');
    if (!res.data.success) throw new Error(`Failed to get inbounds: ${res.data.msg}`);
    return res.data.obj as PanelInbound[];
  }

  async getInbound(id: number): Promise<PanelInbound> {
    await this.ensureAuth();
    const res = await this.client.get(`/panel/api/inbounds/get/${id}`);
    if (!res.data.success) throw new Error(`Failed to get inbound ${id}: ${res.data.msg}`);
    return res.data.obj as PanelInbound;
  }

  // ── Clients ───────────────────────────────────────────────

  async getClient(email: string): Promise<PanelClient | null> {
    await this.ensureAuth();
    const res = await this.client.get(`/panel/api/clients/get/${encodeURIComponent(email)}`);
    if (!res.data.success) {
      logger.warn(`[Panel] Failed to get client: ${email}`);
      return null;
    }
    return res.data.obj as PanelClient;
  }

  async addClient(params: {
    inboundIds: number[];
    email: string;
    totalGb: number;       // 0 = unlimited
    expiryDays: number;
    limitIp: number;
    tgId?: string;
    comment?: string;
  }): Promise<{ uuid: string; email: string; client: PanelClient }> {
    await this.ensureAuth();

    const expiryTime = params.expiryDays > 0
      ? Date.now() + params.expiryDays * 24 * 60 * 60 * 1000
      : 0;

    const res = await this.client.post('/panel/api/clients/add', {
      client: {
        email: params.email,
        totalGB: params.totalGb * 1024 * 1024 * 1024, // Convert GB to bytes
        expiryTime,
        tgId: params.tgId ?? '',
        limitIp: params.limitIp,
        enable: true,
      },
      inboundIds: params.inboundIds,
    });

    if (!res.data.success) throw new Error(`Failed to add client: ${res.data.msg}`);

    // The add endpoint does not return the full client.
    // We use the new getClient method to fetch it.
    const client = await this.getClient(params.email);
    if (!client) throw new Error(`Failed to retrieve newly created client: ${params.email}`);

    const uuid = client.id ?? '';

    logger.info(`[Panel] Client added: ${params.email} (${uuid})`);

    return { uuid, email: params.email, client: client };
  }

  async updateClient(email: string, updates: Partial<PanelClient>): Promise<void> {
    await this.ensureAuth();

    const currentClient = await this.getClient(email);
    if (!currentClient) throw new Error(`Client not found for update: ${email}`);

    // Since 3x-ui API requires replacing the row, we must supply the full set of fields.
    const updatedClient = {
        ...currentClient,
        ...updates
    };

    const res = await this.client.post(
      `/panel/api/clients/update/${encodeURIComponent(email)}`,
      updatedClient,
    );

    if (!res.data.success) throw new Error(`Failed to update client: ${res.data.msg}`);
    logger.info(`[Panel] Client updated: ${email}`);
  }

  async deleteClient(email: string, keepTraffic?: boolean): Promise<void> {
    await this.ensureAuth();
    const qs = keepTraffic ? '?keepTraffic=1' : '';
    const res = await this.client.post(`/panel/api/clients/del/${encodeURIComponent(email)}${qs}`);
    if (!res.data.success) throw new Error(`Failed to delete client: ${res.data.msg}`);
    logger.info(`[Panel] Client deleted: ${email}`);
  }

  async resetClientTraffic(email: string): Promise<void> {
    await this.ensureAuth();
    const res = await this.client.post(`/panel/api/clients/resetTraffic/${encodeURIComponent(email)}`);
    if (!res.data.success) throw new Error(`Failed to reset traffic: ${res.data.msg}`);
  }

  async getClientStat(email: string): Promise<PanelClientStat | null> {
    await this.ensureAuth();
    const res = await this.client.get(`/panel/api/clients/traffic/${encodeURIComponent(email)}`);
    if (!res.data.success) return null;
    return res.data.obj as PanelClientStat;
  }

  async getClients(): Promise<PanelClient[]> {
    await this.ensureAuth();
    const res = await this.client.get('/panel/api/clients/list');
    if (!res.data.success) return [];
    return res.data.obj as PanelClient[];
  }

  // ── Config link generation ────────────────────────────────

  generateVlessLink(params: {
    uuid: string;
    address: string;
    port: number;
    remark: string;
    network?: string;
    security?: string;
    sni?: string;
    fingerprint?: string;
    path?: string;
    host?: string;
  }): string {
    const query = new URLSearchParams({
      type: params.network ?? 'tcp',
      security: params.security ?? 'none',
      ...(params.sni ? { sni: params.sni } : {}),
      ...(params.fingerprint ? { fp: params.fingerprint } : {}),
      ...(params.path ? { path: params.path } : {}),
      ...(params.host ? { host: params.host } : {}),
    });
    const remark = encodeURIComponent(params.remark);
    return `vless://${params.uuid}@${params.address}:${params.port}?${query.toString()}#${remark}`;
  }

  generateVmessLink(config: Record<string, unknown>): string {
    const encoded = Buffer.from(JSON.stringify(config)).toString('base64');
    return `vmess://${encoded}`;
  }

  // Apply template placeholders
  applyTemplate(templateJson: string, values: Record<string, string>): string {
    let result = templateJson;
    for (const [key, value] of Object.entries(values)) {
      result = result.replaceAll(`{{${key}}}`, value);
    }
    return result;
  }
}

export const panelApi = new PanelApiClient();
