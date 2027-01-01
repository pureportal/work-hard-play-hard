import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "../components/IconButton";
import { MessageSlot } from "../components/MessageSlot";
import { OfficeApiError } from "../office-api/client";
import { fetchGitHubRepositories, type GitHubRepositoryPage } from "../office-api/github";

export function GitHubRepositoryPicker({ value, onChange, installationUrl, onReconnect }: {
  value: string; onChange: (repository: string) => void; installationUrl: string | null;
  onReconnect: () => void;
}) {
  const id = useId();
  const errorId = useId();
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors.at(-1)!;
  const [result, setResult] = useState<GitHubRepositoryPage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const refresh = () => setRetry((value) => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    void fetchGitHubRepositories(cursor, controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      setResult(next);
      setLoading(false);
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      setResult(undefined);
      setLoading(false);
      if (failure instanceof OfficeApiError && failure.reason === "github_reconnect") onReconnect();
      else setError(failure instanceof Error ? failure.message : "Repositories could not load. Try again.");
    });
    return () => controller.abort();
  }, [cursor, retry, onReconnect]);
  return <div className="github-repository-picker" aria-busy={loading}>
    <div className="github-repository-label">
      <label htmlFor={id}>Repository</label>
      {(cursors.length > 1 || result?.nextCursor) && <div className="github-repository-pages">
        <IconButton label="Previous repositories" icon={ChevronLeft} disabled={cursors.length === 1 || loading} onClick={() => setCursors(cursors.slice(0, -1))} />
        <IconButton label="More repositories" icon={ChevronRight} disabled={loading || !result?.nextCursor} onClick={() => setCursors([...cursors, result!.nextCursor])} />
      </div>}
      {installationUrl && <a href={installationUrl} target="_blank" rel="noopener noreferrer">Manage repositories</a>}
    </div>
    <select id={id} value={value} disabled={loading || !result} aria-describedby={errorId} onChange={(event) => onChange(event.target.value)}>
      <option value="">{error ? "Repositories unavailable" : !result ? "Loading…" : result.items.length ? "Choose repository" : "No repositories found."}</option>
      {value && !result?.items.some((repo) => repo.fullName === value) && <option value={value}>{value}</option>}
      {result?.items.map((repo) => <option key={repo.fullName} value={repo.fullName}>{repo.fullName}{repo.private ? " · Private" : ""}</option>)}
    </select>
    <MessageSlot id={errorId} className="github-error">{error && <>{error} <button className="text-button" onClick={() => setRetry((value) => value + 1)}>Retry</button></>}</MessageSlot>
  </div>;
}
