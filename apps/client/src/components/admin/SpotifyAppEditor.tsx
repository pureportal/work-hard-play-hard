import { useEffect, useState } from "react";
import type { SpotifyAdminSettings, SpotifyAppSettings } from "@workhard/shared";
import { fetchSpotifyAdminSettings, updateSpotifyAdminSettings } from "../../office-api/spotify";
import { MessageSlot } from "../MessageSlot";
import { StableLabel } from "../StableLabel";
import { OAuthRedirectUriField } from "./OAuthRedirectUriField";
import { getRecommendedRedirectUri } from "./oauth-redirect-uri";

export function SpotifyAppEditor() {
  const recommendedUri = getRecommendedRedirectUri("spotify");
  const [saved, setSaved] = useState<SpotifyAdminSettings>();
  const [clientId, setClientId] = useState("");
  const [redirectUri, setRedirectUri] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    fetchSpotifyAdminSettings().then((settings) => {
      if (active) { setSaved(settings); setClientId(settings.clientId); setRedirectUri(settings.redirectUri || recommendedUri || ""); }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Spotify settings could not load."); });
    return () => { active = false; };
  }, [recommendedUri]);
  const settings: SpotifyAppSettings = { clientId: clientId.trim(), redirectUri: clientId.trim() ? redirectUri.trim() : "" };
  const changed = Boolean(saved && (saved.clientId !== settings.clientId || saved.redirectUri !== settings.redirectUri));
  return <form className="admin-settings-form" aria-busy={!saved && !error} onSubmit={async (event) => {
    event.preventDefault();
    if (!saved || busy || !changed) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await updateSpotifyAdminSettings(settings);
      setSaved(result); setClientId(result.clientId); setRedirectUri(result.redirectUri || recommendedUri || "");
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Spotify settings could not be saved."); }
    finally { setBusy(false); }
  }}>
    <div className="admin-integration-setup">
      <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer">Open Spotify developer dashboard</a>
      <details>
        <summary>Setup steps</summary>
        <ol>
          <li>Create a Web API app.</li>
          <li>Add the Redirect URI below in the app’s settings, then copy its Client ID into this form.</li>
          <li>For a development app, add the Spotify accounts that will connect under <strong>Users Management</strong>.</li>
        </ol>
      </details>
    </div>
    <fieldset disabled={!saved || busy}>
      <label>Client ID<input value={clientId} maxLength={128} onChange={(event) => setClientId(event.target.value)} autoComplete="off" /></label>
      <OAuthRedirectUriField provider="spotify" value={redirectUri} recommendedUri={recommendedUri} required={Boolean(settings.clientId)} onChange={setRedirectUri} />
      <MessageSlot role="status">{clientId && saved && !saved.encryptionReady
        ? "Set SPOTIFY_TOKEN_KEY on the server to enable Spotify."
        : changed && saved?.clientId && "Saving disconnects Spotify for everyone."}</MessageSlot>
      <div className="message-actions">
        <button className="primary-button" disabled={!changed}>
          <StableLabel options={["Save Spotify", "Saving…"]}>{busy ? "Saving…" : "Save Spotify"}</StableLabel>
        </button>
        <MessageSlot className="settings-error">{error}</MessageSlot>
      </div>
    </fieldset>
  </form>;
}
