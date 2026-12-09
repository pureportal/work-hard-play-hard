import { DEFAULT_CORPORATE_IDENTITY } from "@workhard/shared";
import { useEffect, useState } from "react";
import { ApiError, fetchSession } from "../api";
import { BrandMark } from "../components/BrandMark";
import { resolveServerUrl } from "../server-url";

interface ConsentView {
  requestId: string;
  csrf: string;
  clientName: string;
  scopes: string[];
}

type ConsentState =
  | { status: "loading" }
  | { status: "ready"; view: ConsentView }
  | { status: "invalid"; message: string };

async function loadConsent(requestId: string): Promise<ConsentState> {
  const response = await fetch(resolveServerUrl(`/v1/oauth/consent?request=${encodeURIComponent(requestId)}`), {
    credentials: "include",
    cache: "no-store",
  });
  if (response.status === 401) throw new ApiError("Sign in to continue.", 401);
  const body = await response.json() as { status: string; location?: string; view?: ConsentView; message?: string };
  if (body.status === "redirect" && body.location) {
    window.location.replace(body.location);
    return { status: "loading" };
  }
  if (body.status === "ready" && body.view) return { status: "ready", view: body.view };
  return { status: "invalid", message: body.message ?? "Start again from your app." };
}

export function ConsentPage() {
  const requestId = new URLSearchParams(window.location.search).get("request") ?? "";
  const [state, setState] = useState<ConsentState>({ status: "loading" });
  const [identity, setIdentity] = useState(DEFAULT_CORPORATE_IDENTITY);

  useEffect(() => {
    let active = true;
    void fetchSession().then(async (session) => {
      if (!active) return;
      setIdentity(session.corporateIdentity);
      if (!session.user) {
        window.location.replace(`/?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const next = await loadConsent(requestId);
      if (active) setState(next);
    }).catch((reason: unknown) => {
      if (active) setState({ status: "invalid", message: reason instanceof Error ? reason.message : "Start again from your app." });
    });
    return () => {
      active = false;
    };
  }, [requestId]);

  return (
    <main className="auth-shell centered">
      <div className="auth-layout">
        <section className="auth-card" aria-labelledby="consent-title">
          <span className="auth-brand"><BrandMark identity={identity} size={27} /></span>
          {state.status === "ready" && <>
            <h1 id="consent-title">Allow {state.view.clientName}?</h1>
            <form className="auth-form" method="post" action={resolveServerUrl("/v1/oauth/consent")}>
              <input type="hidden" name="request" value={state.view.requestId} />
              <input type="hidden" name="csrf" value={state.view.csrf} />
              {state.view.scopes.map((scope) => <input key={scope} type="hidden" name="scope" value={scope} />)}
              <button type="submit" name="decision" value="allow" className="auth-submit">Allow</button>
              <button type="submit" name="decision" value="deny" className="auth-link-button">Deny</button>
            </form>
          </>}
          {state.status === "invalid" && <h1 id="consent-title">{state.message}</h1>}
        </section>
      </div>
    </main>
  );
}
