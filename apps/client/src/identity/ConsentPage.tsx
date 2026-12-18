import { DEFAULT_CORPORATE_IDENTITY } from "@workhard/shared";
import { useEffect, useState } from "react";
import { fetchSession } from "../api";
import { BrandMark } from "../components/BrandMark";
import { officeApi } from "../office-api/client";
import type { paths } from "../office-api/schema";
import "./consent.css";

type AuthorizationRequest = paths["/authorization-requests/{requestId}"]["get"]["responses"][200]["content"]["application/json"];
type ReadyRequest = Extract<AuthorizationRequest, { status: "ready" }>;
type Scope = ReadyRequest["scopes"][number];

const OPTIONAL_SCOPES: { scope: Scope; label: string }[] = [
  { scope: "mcp:write", label: "Change your status and open conversations" },
  { scope: "mcp:execute", label: "Post messages as you" },
];

type ConsentState =
  | { status: "loading" }
  | { status: "ready"; request: ReadyRequest; organizationId: string | null }
  | { status: "invalid"; message: string };

function TrustLine({ trust }: { trust: ReadyRequest["trust"] }) {
  if (trust.kind === "verified") return <p>Published by {trust.domain}</p>;
  if (trust.kind === "desktop") return <p>App on this device</p>;
  return <p>Unverified app. It returns to {trust.redirectHost}.</p>;
}

export function ConsentPage() {
  const requestId = new URLSearchParams(window.location.search).get("request") ?? "";
  const [state, setState] = useState<ConsentState>({ status: "loading" });
  const [identity, setIdentity] = useState(DEFAULT_CORPORATE_IDENTITY);
  const [granted, setGranted] = useState<Scope[]>([]);
  const [deciding, setDeciding] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchSession().then(async (session) => {
      if (!active) return;
      setIdentity(session.corporateIdentity);
      if (!session.user) {
        window.location.replace(`/?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const { data } = await officeApi.GET("/authorization-requests/{requestId}", { params: { path: { requestId } } });
      if (!active) return;
      if (data?.status === "redirect") {
        window.location.replace(data.location);
        return;
      }
      if (data?.status === "ready") {
        setGranted(data.scopes.filter((scope) => scope !== "mcp:read"));
        setState({ status: "ready", request: data, organizationId: session.organizationId });
        return;
      }
      setState({ status: "invalid", message: data?.message ?? "This request has expired. Start again from your app." });
    }).catch(() => {
      if (active) setState({ status: "invalid", message: "This request has expired. Start again from your app." });
    });
    return () => {
      active = false;
    };
  }, [requestId]);

  const decide = async (decision: "allow" | "deny") => {
    if (state.status !== "ready") return;
    setDeciding(true);
    setFailed(false);
    const { data } = await officeApi.POST("/authorization-requests/{requestId}/decide", {
      params: { path: { requestId } },
      body: { decision, scopes: ["mcp:read", ...granted], tenantId: state.organizationId },
    }).catch(() => ({ data: undefined }));
    if (data) {
      window.location.assign(data.location);
      return;
    }
    setFailed(true);
    setDeciding(false);
  };

  const request = state.status === "ready" ? state.request : null;
  const requested = request ? OPTIONAL_SCOPES.filter(({ scope }) => request.scopes.includes(scope)) : [];

  return (
    <main className="auth-shell centered">
      <div className="auth-layout">
        <section className="auth-card consent-card" aria-labelledby="consent-title">
          <span className="auth-brand"><BrandMark identity={identity} size={27} /></span>
          {request && <>
            <div className="consent-client">
              {request.logoUri && <img src={request.logoUri} alt="" width={40} height={40} />}
              <h1 id="consent-title">
                {request.purpose === "first_party" ? `Sign in to ${request.clientName}?` : `Connect ${request.clientName} to ${identity.applicationName}?`}
              </h1>
            </div>
            <TrustLine trust={request.trust} />
            {request.purpose === "mcp" && <fieldset className="consent-scopes">
              <legend>It can</legend>
              <label><input type="checkbox" checked disabled /> See people, rooms, conversations and meetings</label>
              {requested.map(({ scope, label }) => (
                <label key={scope}>
                  <input
                    type="checkbox"
                    checked={granted.includes(scope)}
                    onChange={(event) => setGranted((current) => event.target.checked ? [...current, scope] : current.filter((value) => value !== scope))}
                  />
                  {" "}{label}
                </label>
              ))}
            </fieldset>}
            {failed && <p role="alert">That did not work. Start again from your app.</p>}
            <div className="auth-form">
              <button type="button" className="auth-submit" disabled={deciding} onClick={() => void decide("allow")}>
                {request.purpose === "first_party" ? "Sign in" : "Connect"}
              </button>
              <button type="button" className="auth-link-button" disabled={deciding} onClick={() => void decide("deny")}>Cancel</button>
            </div>
          </>}
          {state.status === "invalid" && <h1 id="consent-title">{state.message}</h1>}
        </section>
      </div>
    </main>
  );
}
