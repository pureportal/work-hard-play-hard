import { implement } from "@orpc/server";
import { actorOf, guard, type ApiContext } from "@pureportal/api";
import type { AuditAlert, AuditEvent } from "@pureportal/server";
import type { Pool } from "pg";
import { connectedAppAlertsContract } from "./contract/connected-app-alerts.js";
import { keyedPage, newestFirst } from "./office/paging.js";

const DAY_MS = 86_400_000;

interface AlertRow {
  grant_id: string;
  kind: AuditAlert;
  tool: string;
  request_id: string;
  created_at: Date;
}

export async function recordConnectedAppAlert(pool: Pool, alert: AuditAlert, event: AuditEvent): Promise<void> {
  if (!event.grantId) return;
  await pool.query(
    "insert into connected_app_alerts (grant_id, kind, day, user_id, tool, request_id, created_at) values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing",
    [event.grantId, alert, event.at.toISOString().slice(0, 10), event.userId, event.tool, event.requestId, event.at],
  );
  await pool.query("delete from connected_app_alerts where created_at < $1", [new Date(event.at.getTime() - 2 * DAY_MS)]);
}

export function connectedAppAlertsRouter(pool: Pool) {
  const alerts = implement(connectedAppAlertsContract).$context<ApiContext>().use(guard);
  return implement(connectedAppAlertsContract).$context<ApiContext>().router({
    list: alerts.list.handler(async ({ input, context }) => {
      const { rows } = await pool.query<AlertRow>(
        "select grant_id, kind, tool, request_id, created_at from connected_app_alerts where user_id = $1 and created_at > $2",
        [actorOf(context).userId, new Date(Date.now() - DAY_MS)],
      );
      const items = rows.map((row) => ({
        connectionId: row.grant_id,
        kind: row.kind,
        tool: row.tool,
        requestId: row.request_id,
        at: row.created_at.toISOString(),
      }));
      return keyedPage(items, (item) => `${newestFirst(item.at)}:${item.connectionId}:${item.kind}`, input);
    }),
  });
}
