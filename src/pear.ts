import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const DEFAULT_BASE_URL = "http://127.0.0.1:26538";

export interface NowPlaying {
  title: string;
  artist: string;
  album?: string | null;
  url?: string;
}

interface Config {
  clientId?: string;
  token?: string;
  baseUrl?: string;
}

export class PearError extends Error {}

export class PearApi {
  private config: Config;
  private readonly configPath: string;

  constructor() {
    this.configPath = join(homedir(), ".gentle-yt.json");
    this.config = this.loadConfig();
  }

  private loadConfig(): Config {
    try {
      if (existsSync(this.configPath)) {
        const parsed = JSON.parse(readFileSync(this.configPath, "utf8")) as Config;
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      // fall through to defaults
    }
    return {};
  }

  private saveConfig(): void {
    try {
      writeFileSync(this.configPath, JSON.stringify(this.config, null, 2) + "\n", {
        mode: 0o600,
      });
    } catch {
      // non-fatal: next run re-authenticates
    }
  }

  get baseUrl(): string {
    return this.config.baseUrl || process.env.PEAR_API_URL || DEFAULT_BASE_URL;
  }

  setBaseUrl(url: string): void {
    this.config.baseUrl = url;
    this.saveConfig();
  }

  private clientId(): string {
    if (!this.config.clientId) {
      this.config.clientId = `gentle-yt-${randomUUID().slice(0, 8)}`;
      this.saveConfig();
    }
    return this.config.clientId;
  }

  /**
   * POST /auth/{id}. The first time, Pear Desktop shows an Allow/Deny dialog
   * (AUTH_AT_FIRST); once allowed, the id lands in `authorizedClients` and
   * later calls return a fresh token without prompting.
   */
  async authenticate(): Promise<void> {
    const res = await fetch(`${this.baseUrl}/auth/${encodeURIComponent(this.clientId())}`, {
      method: "POST",
    });
    if (!res.ok) {
      throw new PearError(
        `authentication failed (HTTP ${res.status}). Confirm Pear Desktop is running and its api-server plugin is enabled.`,
      );
    }
    const body = (await res.json()) as { accessToken?: string };
    if (!body.accessToken) throw new PearError("authentication response missing token");
    this.config.token = body.accessToken;
    this.saveConfig();
  }

  private async authorizedRequest(
    method: string,
    path: string,
    body?: unknown,
    retry = true,
  ): Promise<Response> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.config.token) headers["authorization"] = `Bearer ${this.config.token}`;

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      const code = (error as { cause?: { code?: string } }).cause?.code;
      if (code === "ECONNREFUSED") {
        throw new PearError(
          "could not reach Pear Desktop. Is it running with the api-server plugin enabled?",
        );
      }
      throw error;
    }

    if ((res.status === 401 || res.status === 403) && retry) {
      await this.authenticate();
      return this.authorizedRequest(method, path, body, false);
    }
    return res;
  }

  private async post(path: string, body?: unknown): Promise<void> {
    const res = await this.authorizedRequest("POST", path, body);
    if (!res.ok) throw new PearError(`request ${path} failed (HTTP ${res.status})`);
  }

  private async get<T>(path: string): Promise<T> {
    const res = await this.authorizedRequest("GET", path);
    if (!res.ok) throw new PearError(`request ${path} failed (HTTP ${res.status})`);
    return (await res.json()) as T;
  }

  toggle(): Promise<void> {
    return this.post("/api/v1/toggle-play");
  }

  play(): Promise<void> {
    return this.post("/api/v1/play");
  }

  pause(): Promise<void> {
    return this.post("/api/v1/pause");
  }

  next(): Promise<void> {
    return this.post("/api/v1/next");
  }

  previous(): Promise<void> {
    return this.post("/api/v1/previous");
  }

  setVolume(volume: number): Promise<void> {
    return this.post("/api/v1/volume", { volume });
  }

  /**
   * `silent` suppresses the auto-auth retry (and its Allow/Deny dialog), so the
   * sidebar poll never pops a dialog on its own; explicit commands still do.
   */
  async nowPlaying(silent = false): Promise<NowPlaying | null> {
    try {
      const res = await this.authorizedRequest("GET", "/api/v1/song", undefined, !silent);
      if (!res.ok) return null;
      return (await res.json()) as NowPlaying;
    } catch {
      return null;
    }
  }
}
