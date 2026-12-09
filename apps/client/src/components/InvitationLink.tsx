import { useState } from "react";
import "../invite-member.css";

export function InvitationLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  return <div className="invitation-link">
    <input aria-label="Invitation link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
    <button type="button" className="secondary-button" onClick={async () => {
      setCopyFailed(false);
      try { await navigator.clipboard.writeText(link); setCopied(true); }
      catch { setCopyFailed(true); }
    }}>{copied ? "Copied" : "Copy link"}</button>
    {copyFailed && <p role="alert">Could not copy. Select the link and copy it manually.</p>}
  </div>;
}
