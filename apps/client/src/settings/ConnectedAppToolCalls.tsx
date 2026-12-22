import { useEffect, useState } from "react";
import { officeApi } from "../office-api/client";
import type { paths } from "../office-api/schema";

type ToolCall = paths["/connected-apps/{connectionId}/tool-calls"]["get"]["responses"][200]["content"]["application/json"]["items"][number];

export function ConnectedAppToolCalls({ connectionId }: { connectionId: string }) {
  const [calls, setCalls] = useState<ToolCall[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void officeApi.GET("/connected-apps/{connectionId}/tool-calls", { params: { path: { connectionId }, query: { limit: 50 } } }).then(({ data, error }) => {
      if (!active) return;
      if (error) setFailed(true);
      else setCalls(data.items);
    });
    return () => {
      active = false;
    };
  }, [connectionId]);

  if (failed) return <p role="alert" className="connected-app-calls">That did not work. Try again.</p>;
  if (!calls) return null;
  if (calls.length === 0) return <p className="connected-app-calls">No tool calls</p>;
  return <ol className="connected-app-calls" aria-label="Tool calls">
    {calls.map((call) => <li key={call.requestId}>
      <code>{call.tool}</code>
      <span>{call.write ? "Write" : "Read"}</span>
      <time dateTime={call.at}>{new Date(call.at).toLocaleString()}</time>
    </li>)}
  </ol>;
}
