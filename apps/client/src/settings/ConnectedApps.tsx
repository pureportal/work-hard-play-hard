import { useEffect, useState } from "react";
import { officeApi } from "../office-api/client";
import type { paths } from "../office-api/schema";

type ConnectedAppsQuery = NonNullable<paths["/connected-apps"]["get"]["parameters"]["query"]>;
type ConnectedAppsPage = paths["/connected-apps"]["get"]["responses"][200]["content"]["application/json"];
type ConnectedApp = ConnectedAppsPage["items"][number];

const SCOPE_LABEL: Record<ConnectedApp["scopes"][number], string> = {
  "mcp:read": "Read",
  "mcp:write": "Change status",
  "mcp:execute": "Post messages",
};

const PAGE_SIZE = 100;

async function loadConnectedApps(): Promise<ConnectedApp[]> {
  const apps: ConnectedApp[] = [];
  let cursor: string | null = null;
  do {
    const query: ConnectedAppsQuery = cursor ? { limit: PAGE_SIZE, cursor } : { limit: PAGE_SIZE };
    const { data, error } = await officeApi.GET("/connected-apps", { params: { query } });
    if (error) throw new Error(error.detail);
    const page: ConnectedAppsPage = data;
    apps.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return apps;
}

function lastUsed(app: ConnectedApp): string {
  return app.lastUsedAt ? `Last used ${new Date(app.lastUsedAt).toLocaleString()}` : "Never used";
}

export function ConnectedApps() {
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadConnectedApps().then(
      (loaded) => { if (active) setApps(loaded); },
      () => { if (active) setFailed(true); },
    );
    return () => {
      active = false;
    };
  }, []);

  const revoke = async (app: ConnectedApp) => {
    setFailed(false);
    const { error } = await officeApi.DELETE("/connected-apps/{connectionId}", { params: { path: { connectionId: app.id } } });
    setConfirming(null);
    if (error) {
      setFailed(true);
      return;
    }
    setApps((current) => current?.filter((candidate) => candidate.id !== app.id) ?? null);
  };

  return <div className="connected-apps">
    {failed && <p role="alert">That did not work. Try again.</p>}
    {apps?.length === 0 && <p>No apps</p>}
    {apps && apps.length > 0 && <ul>
      {apps.map((app) => <li key={app.id}>
        <div>
          <strong>{app.name}</strong>
          <span>{app.scopes.map((scope) => SCOPE_LABEL[scope]).join(", ")}</span>
          <span>{lastUsed(app)}{app.toolCalls > 0 ? ` · ${app.toolCalls} tool calls` : ""}</span>
        </div>
        {confirming === app.id
          ? <button type="button" className="primary-button" onClick={() => void revoke(app)}>Revoke {app.name}</button>
          : <button type="button" className="secondary-button" onClick={() => setConfirming(app.id)}>Revoke</button>}
      </li>)}
    </ul>}
  </div>;
}
