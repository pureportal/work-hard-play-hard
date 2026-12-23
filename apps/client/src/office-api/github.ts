import type { GitHubAdminSettings, GitHubAppSettings, GitHubMailroom, GitHubMailroomView, GitHubRepository, GitHubStatus } from "@workhard/shared";
import { isNativeClient } from "../native-client";
import { failure, officeApi } from "./client";

export interface GitHubRepositoryPage {
  items: GitHubRepository[];
  nextCursor: string | null;
}

export async function fetchGitHubStatus(): Promise<GitHubStatus> {
  const { data, error, response } = await officeApi.GET("/github-connections/current", { cache: "no-store" });
  if (!data) throw failure(error, response, "GitHub could not load. Try again.");
  return data;
}

export async function connectGitHub(): Promise<string> {
  const { data, error, response } = await officeApi.POST("/github-connections/authorize", { body: { native: isNativeClient() } });
  if (!data) throw failure(error, response, "GitHub could not connect. Try again.");
  return data.url;
}

export async function disconnectGitHub(): Promise<GitHubStatus> {
  const { error, response } = await officeApi.DELETE("/github-connections/current");
  if (error) throw failure(error, response, "GitHub could not be disconnected. Try again.");
  return fetchGitHubStatus();
}

export async function fetchGitHubRepositories(cursor: string | null, signal: AbortSignal): Promise<GitHubRepositoryPage> {
  const { data, error, response } = await officeApi.GET("/github-repositories", {
    params: { query: { limit: 50, ...(cursor ? { cursor } : {}) } },
    cache: "no-store",
    signal,
  });
  if (!data) throw failure(error, response, "Repositories could not load. Try again.");
  return data;
}

export async function fetchGitHubMailroom(objectId: string, repository: string, view: GitHubMailroomView, cursor: string | null, signal: AbortSignal): Promise<GitHubMailroom> {
  const { data, error, response } = await officeApi.GET("/github-trays/{objectId}", {
    params: { path: { objectId }, query: { repository, view, ...(cursor ? { cursor } : {}) } },
    cache: "no-store",
    signal,
  });
  if (!data) throw failure(error, response, "Pull requests could not load. Try again.");
  return data;
}

export async function fetchGitHubAdminSettings(): Promise<GitHubAdminSettings> {
  const { data, error, response } = await officeApi.GET("/github-settings", { cache: "no-store" });
  if (!data) throw failure(error, response, "GitHub settings could not load.");
  return data;
}

export async function updateGitHubAdminSettings(settings: GitHubAppSettings & { clientSecret?: string }): Promise<GitHubAdminSettings> {
  const { data, error, response } = await officeApi.PUT("/github-settings", { body: settings });
  if (!data) throw failure(error, response, "GitHub settings could not be saved. Try again.");
  return data;
}
