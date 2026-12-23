import { ApiError } from "@pureportal/api";
import type { GitHubAdminSettings, GitHubAppSettingsUpdate } from "@workhard/shared";
import type { WorkspaceStore } from "../store.js";
import { githubAppSettingsSchema, resolveGitHubConfig, storeGitHubConfig } from "./github-config.js";
import type { GitHubAppSettingsRecord } from "./github-record.js";
import type { GitHubService } from "./github-service.js";

export interface GitHubSettingsOptions {
  store: WorkspaceStore;
  service: GitHubService;
  encryptionKey: Buffer | undefined;
  persist: () => Promise<void>;
}

export class GitHubSettings {
  private updating = false;
  private applied: GitHubAppSettingsRecord | null;

  constructor(private readonly options: GitHubSettingsOptions) {
    this.applied = options.store.getGitHubAppSettings();
  }

  view(): GitHubAdminSettings {
    const settings = this.options.store.getGitHubAppSettings();
    return {
      clientId: settings?.clientId ?? "",
      appSlug: settings?.appSlug ?? "",
      redirectUri: settings?.redirectUri ?? "",
      hasClientSecret: Boolean(settings?.encryptedClientSecret),
      encryptionReady: Boolean(this.options.encryptionKey),
      needsApply: Boolean(settings?.connectionsResetPending),
    };
  }

  async update(update: GitHubAppSettingsUpdate): Promise<GitHubAdminSettings> {
    const settings = this.record(update);
    if (this.updating) throw new ApiError("conflict", "Settings are being saved. Try again.", { reason: "settings_busy" });
    this.updating = true;
    try {
      if (!this.isApplied(settings)) await this.apply(settings);
      return this.view();
    } finally {
      this.updating = false;
    }
  }

  private record(update: GitHubAppSettingsUpdate): GitHubAppSettingsRecord {
    const { encryptionKey, store } = this.options;
    const parsed = githubAppSettingsSchema.safeParse(update);
    if (!parsed.success) throw new ApiError("invalid_input", parsed.error.issues[0]!.message);
    const { clientId, clientSecret, appSlug, redirectUri } = parsed.data;
    if (!clientId) return { clientId, appSlug, redirectUri, encryptedClientSecret: null, connectionsResetPending: false };
    if (!encryptionKey) {
      throw new ApiError("unavailable", "Set GITHUB_TOKEN_KEY on the server before saving GitHub settings.", { reason: "github_key_required" });
    }
    if (clientSecret) return storeGitHubConfig({ clientId, clientSecret, appSlug, redirectUri, encryptionKey });
    const previous = store.getGitHubAppSettings();
    if (clientId !== previous?.clientId || !previous.encryptedClientSecret) {
      throw new ApiError("invalid_input", "Enter the client secret for this GitHub App.", { reason: "github_secret_required" });
    }
    return { clientId, appSlug, redirectUri, encryptedClientSecret: previous.encryptedClientSecret, connectionsResetPending: false };
  }

  private isApplied(settings: GitHubAppSettingsRecord): boolean {
    const { applied } = this;
    return applied !== null && !applied.connectionsResetPending
      && applied.clientId === settings.clientId && applied.appSlug === settings.appSlug
      && applied.redirectUri === settings.redirectUri && applied.encryptedClientSecret === settings.encryptedClientSecret;
  }

  private async apply(settings: GitHubAppSettingsRecord): Promise<void> {
    const { store, service, encryptionKey, persist } = this.options;
    const previous = store.getGitHubAppSettings();
    const config = resolveGitHubConfig(settings, encryptionKey);
    store.updateGitHubAppSettings({ ...settings, connectionsResetPending: true });
    try {
      await persist();
    } catch {
      store.updateGitHubAppSettings(previous);
      throw new ApiError("internal", "GitHub settings could not be saved. Try again.", { reason: "github_settings_failed" });
    }
    this.applied = null;
    try {
      await service.configure(config);
      store.updateGitHubAppSettings(settings);
      await persist();
    } catch {
      throw new ApiError("unavailable", "Settings were saved, but GitHub could not finish applying them. Save again to retry.", { reason: "github_restart_failed" });
    }
    this.applied = settings;
  }
}
