import { useEffect, useState } from "react";
import type { RegistrationSettings } from "@workhard/shared";
import { fetchRegistrationSettings, updateRegistrationSettings } from "../../office-api/administration";

type DefaultRole = RegistrationSettings["defaultRole"];

export function DefaultRoleEditor({ canAssignAdministrators }: { canAssignAdministrators: boolean }) {
  const [saved, setSaved] = useState<DefaultRole>();
  const [role, setRole] = useState<DefaultRole>("member");
  const [loadError, setLoadError] = useState<string>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadError(undefined);
    fetchRegistrationSettings()
      .then(({ defaultRole }) => {
        if (!active) return;
        setSaved(defaultRole);
        setRole(defaultRole);
      })
      .catch((reason: unknown) => { if (active) setLoadError(reason instanceof Error ? reason.message : "Default role could not load."); });
    return () => { active = false; };
  }, [attempt]);

  if (loadError) return <div><p role="alert">{loadError}</p><button className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Retry</button></div>;
  if (!saved) return <p role="status">Loading…</p>;

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      await updateRegistrationSettings({ defaultRole: role });
      setSaved(role);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Default role could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="admin-settings-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label>
        Default role
        <select value={role} disabled={saving} onChange={(event) => setRole(event.target.value as DefaultRole)}>
          {(canAssignAdministrators || saved === "admin") && <option value="admin" disabled={!canAssignAdministrators}>Administrator</option>}
          <option value="member">Member</option>
          <option value="guest">Guest</option>
        </select>
      </label>
      {error && <output className="settings-error" role="alert">{error}</output>}
      <button className="primary-button" disabled={saving || role === saved}>{saving ? "Saving…" : "Save"}</button>
    </form>
  );
}
