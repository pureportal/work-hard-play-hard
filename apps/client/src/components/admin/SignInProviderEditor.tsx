import { StepUpDialog, type Methods } from "@pureportal/auth-react";
import type { CorporateIdentity, SignInConnection, SignInProviderTemplate } from "@workhard/shared";
import { useEffect, useState } from "react";
import { AuthTheme } from "../../identity/AuthTheme";
import { OfficeApiError } from "../../office-api/client";
import { fetchSignInConnection, fetchStepUpMethods, removeSignInConnection, saveSignInConnection } from "../../office-api/sign-in";
import { resolveServerUrl } from "../../server-url";

const PROVIDERS: { value: SignInProviderTemplate; label: string }[] = [
  { value: "entra", label: "Microsoft Entra ID" },
  { value: "google_workspace", label: "Google Workspace" },
  { value: "okta", label: "Okta" },
  { value: "keycloak", label: "Keycloak" },
  { value: "authentik", label: "authentik" },
  { value: "generic", label: "Other OpenID provider" },
];

type NewAccountRole = SignInConnection["newAccountRole"];

export function SignInProviderEditor({ identity }: { identity: CorporateIdentity }) {
  const [saved, setSaved] = useState<SignInConnection | null>();
  const [template, setTemplate] = useState<SignInProviderTemplate>("entra");
  const [issuer, setIssuer] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [newAccountRole, setNewAccountRole] = useState<NewAccountRole>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [confirm, setConfirm] = useState<{ methods: Methods; operation: () => Promise<void> }>();

  const show = (connection: SignInConnection | null) => {
    setSaved(connection);
    setTemplate(connection?.template ?? "entra");
    setIssuer(connection?.issuer ?? "");
    setClientId(connection?.clientId ?? "");
    setNewAccountRole(connection?.newAccountRole ?? null);
    setClientSecret("");
  };

  useEffect(() => {
    let active = true;
    fetchSignInConnection().then((connection) => { if (active) show(connection); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Sign-in settings could not load."); });
    return () => { active = false; };
  }, []);

  const run = async (operation: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await operation();
      show(await fetchSignInConnection());
    } catch (reason) {
      if (reason instanceof OfficeApiError && reason.reason === "step_up_required") setConfirm({ methods: await fetchStepUpMethods(), operation });
      else setError(reason instanceof Error ? reason.message : "Sign-in settings could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const save = () => saveSignInConnection({ template, issuer: issuer.trim(), clientId: clientId.trim(), clientSecret: clientSecret || null, newAccountRole });

  return <form className="admin-settings-form" onSubmit={(event) => { event.preventDefault(); void run(save); }}>
    <fieldset disabled={saved === undefined || busy}>
      <label>Provider<select value={template} onChange={(event) => setTemplate(event.target.value as SignInProviderTemplate)}>
        {PROVIDERS.map((provider) => <option key={provider.value} value={provider.value}>{provider.label}</option>)}
      </select></label>
      <label>Issuer URL<input type="url" value={issuer} required maxLength={512} onChange={(event) => setIssuer(event.target.value)} /></label>
      <label>Client ID<input value={clientId} required maxLength={256} autoComplete="off" onChange={(event) => setClientId(event.target.value)} /></label>
      <label>Client secret<input type="password" value={clientSecret} required={!saved || saved.template !== template} maxLength={1024} autoComplete="new-password" onChange={(event) => setClientSecret(event.target.value)} /></label>
      <label>Redirect URI<input value={resolveServerUrl("/auth/federation/callback")} readOnly /></label>
      <label>New accounts<select value={newAccountRole ?? "off"} onChange={(event) => setNewAccountRole(event.target.value === "off" ? null : event.target.value as NonNullable<NewAccountRole>)}>
        <option value="off">Invited only</option><option value="member">Member</option><option value="guest">Guest</option>
      </select></label>
      <button className="primary-button">{busy ? "Saving…" : "Save"}</button>
      {saved && <button type="button" className="secondary-button" onClick={() => void run(removeSignInConnection)}>Remove</button>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {confirm && <AuthTheme identity={identity} locale="en">
      <StepUpDialog methods={confirm.methods}
        onVerified={() => { const { operation } = confirm; setConfirm(undefined); void run(operation); }}
        onCancel={() => setConfirm(undefined)} />
    </AuthTheme>}
  </form>;
}
