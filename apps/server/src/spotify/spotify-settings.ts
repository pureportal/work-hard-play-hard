import { ApiError } from "@pureportal/api";
import type { SpotifyAdminSettings, SpotifyAppSettings } from "@workhard/shared";
import type { WorkspaceStore } from "../store.js";
import type { SpotifyService } from "./spotify-service.js";

export interface SpotifySettingsOptions {
  store: WorkspaceStore;
  service: SpotifyService;
  encryptionKey: Buffer | undefined;
  persist: () => Promise<void>;
  reportError: (error: unknown) => void;
}

export class SpotifySettings {
  private updating = false;
  private applied: string;

  constructor(private readonly options: SpotifySettingsOptions) {
    this.applied = JSON.stringify(options.store.getSpotifyAppSettings());
  }

  view(): SpotifyAdminSettings {
    const { store, encryptionKey } = this.options;
    return { ...(store.getSpotifyAppSettings() ?? { clientId: "", redirectUri: "" }), encryptionReady: Boolean(encryptionKey) };
  }

  async update(settings: SpotifyAppSettings): Promise<SpotifyAdminSettings> {
    if (!isSpotifyApp(settings)) {
      throw new ApiError("invalid_input", "Enter a Client ID and an HTTPS redirect URI ending in /v1/spotify/callback.");
    }
    if (this.updating) throw new ApiError("conflict", "Settings are being saved. Try again.", { reason: "settings_busy" });
    this.updating = true;
    try {
      if (this.applied !== JSON.stringify(settings)) await this.apply(settings);
      return this.view();
    } finally {
      this.updating = false;
    }
  }

  private async apply(settings: SpotifyAppSettings): Promise<void> {
    const { store, service, encryptionKey, persist, reportError } = this.options;
    const previous = store.getSpotifyAppSettings();
    store.updateSpotifyAppSettings(settings);
    try {
      await persist();
    } catch (error) {
      store.updateSpotifyAppSettings(previous);
      throw error;
    }
    try {
      await service.configure(settings.clientId && encryptionKey ? { ...settings, encryptionKey } : undefined);
    } catch (error) {
      reportError(error);
      throw new ApiError("unavailable", "Settings were saved, but Spotify could not restart. Save again to retry.", { reason: "spotify_restart_failed" });
    }
    this.applied = JSON.stringify(settings);
  }
}

function isSpotifyApp({ clientId, redirectUri }: SpotifyAppSettings): boolean {
  if (!clientId) return redirectUri === "";
  const url = URL.parse(redirectUri);
  return /^[a-zA-Z0-9]+$/.test(clientId) && url !== null
    && (url.protocol === "https:" || url.protocol === "http:" && ["127.0.0.1", "[::1]"].includes(url.hostname))
    && !url.username && !url.password && !url.search && !url.hash && url.pathname === "/v1/spotify/callback";
}
