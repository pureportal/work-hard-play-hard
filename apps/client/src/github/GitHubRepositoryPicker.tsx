import { useEffect, useId, useState } from "react";
import { OfficeApiError } from "../office-api/client";
import { fetchGitHubRepositories, type GitHubRepositoryPage } from "../office-api/github";

export function GitHubRepositoryPicker({ value, onChange, installationUrl, onReconnect }: {
  value: string; onChange: (repository: string) => void; installationUrl: string | null;
  onReconnect: () => void;
}) {
  const id = useId();
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors.at(-1)!;
  const [result, setResult] = useState<GitHubRepositoryPage>();
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const refresh = () => setRetry((value) => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError(undefined);
    void fetchGitHubRepositories(cursor, controller.signal).then((next) => {
      if (!controller.signal.aborted) setResult(next);
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      if (failure instanceof OfficeApiError && failure.reason === "github_reconnect") onReconnect();
      else setError(failure instanceof Error ? failure.message : "Repositories could not load. Try again.");
    });
    return () => controller.abort();
  }, [cursor, retry, onReconnect]);
  return <div className="github-repository-picker" aria-busy={!result && !error}>
    <div className="github-repository-label">
      <label htmlFor={id}>Repository</label>
      {installationUrl && <a href={installationUrl} target="_blank" rel="noopener noreferrer">Manage repositories</a>}
    </div>
    <select id={id} value={value} disabled={!result} onChange={(event) => onChange(event.target.value)}>
      <option value="">{error ? "Repositories unavailable" : result ? "Choose repository" : "Loading…"}</option>
      {value && !result?.items.some((repo) => repo.fullName === value) && <option value={value}>{value}</option>}
      {result?.items.map((repo) => <option key={repo.fullName} value={repo.fullName}>{repo.fullName}{repo.private ? " · Private" : ""}</option>)}
    </select>
    {(cursors.length > 1 || result?.nextCursor) && <div className="github-pagination">
      <button className="secondary-button" disabled={cursors.length === 1 || !result && !error} onClick={() => setCursors(cursors.slice(0, -1))}>Previous repositories</button>
      <button className="secondary-button" disabled={!result?.nextCursor} onClick={() => setCursors([...cursors, result!.nextCursor])}>More repositories</button>
    </div>}
    {result?.items.length === 0 && <p>No repositories found.</p>}
    {error && <p role="alert" className="github-error">{error} <button className="text-button" onClick={() => setRetry((value) => value + 1)}>Retry</button></p>}
  </div>;
}
