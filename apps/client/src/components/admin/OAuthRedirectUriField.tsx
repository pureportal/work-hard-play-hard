import { useId, useState } from "react";
import { MessageSlot } from "../MessageSlot";
import { StableLabel } from "../StableLabel";

export function OAuthRedirectUriField({ provider, value, recommendedUri, required, onChange }: {
  provider: "github" | "spotify"; value: string; recommendedUri: string | null; required: boolean; onChange: (value: string) => void;
}) {
  const id = useId();
  const [copiedUri, setCopiedUri] = useState<string>();
  const [copyFailed, setCopyFailed] = useState(false);
  return <div className="admin-redirect-field">
    <label htmlFor={id}>Redirect URI</label>
    <div className="admin-redirect-input">
      <input id={id} type="url" value={value} required={required} maxLength={2048} aria-describedby={`${id}-help`}
        onChange={(event) => { setCopyFailed(false); setCopiedUri(undefined); onChange(event.target.value); }} />
      <button type="button" className="secondary-button" disabled={!value.trim()} aria-live="polite" onClick={async () => {
        setCopyFailed(false); setCopiedUri(undefined);
        try { await navigator.clipboard.writeText(value.trim()); setCopiedUri(value.trim()); }
        catch { setCopyFailed(true); }
      }}><StableLabel options={["Copy URI", "Copied"]}>{copiedUri === value.trim() ? "Copied" : "Copy URI"}</StableLabel></button>
    </div>
    <div className="message-stack">
      <p id={`${id}-help`}>{provider === "github" ? "Use this exact URI as the Callback URL in GitHub." : "Add this exact URI to Redirect URIs in Spotify."}</p>
      <MessageSlot className="settings-error">{copyFailed && "Could not copy. Select the URI and copy it manually."}</MessageSlot>
    </div>
    {recommendedUri && <div className={`admin-redirect-recommendation${value.trim() === recommendedUri ? " is-applied" : ""}`}>
      <p title={recommendedUri}>Recommended: <code>{recommendedUri}</code></p>
      <button type="button" className="secondary-button" onClick={() => {
        setCopyFailed(false); setCopiedUri(undefined); onChange(recommendedUri);
      }}>Use recommended URI</button>
    </div>}
    {!recommendedUri && <p>Open the server using HTTPS, or a loopback IP such as 127.0.0.1 for local setup, to get a recommended URI.</p>}
  </div>;
}
