import { useEffect, useState } from "react";
import type { ApprovalRates } from "@workhard/shared";
import { fetchApprovalRates, updateApprovalRates } from "../../office-api/administration";
import { MessageSlot } from "../MessageSlot";
import { StableLabel } from "../StableLabel";

const categories: { key: keyof ApprovalRates; label: string }[] = [
  { key: "serverSettings", label: "Server settings" },
  { key: "building", label: "Building and rooms" },
  { key: "organisation", label: "Organisation" },
  { key: "funds", label: "Funds" },
];

function draftFromRates(rates: ApprovalRates): Record<keyof ApprovalRates, string> {
  return {
    serverSettings: String(rates.serverSettings),
    building: String(rates.building),
    organisation: String(rates.organisation),
    funds: String(rates.funds),
  };
}

export function ApprovalRatesEditor() {
  const [saved, setSaved] = useState<ApprovalRates>();
  const [draft, setDraft] = useState<Record<keyof ApprovalRates, string>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError(undefined);
    fetchApprovalRates().then((rates) => {
      if (active) {
        setSaved(rates);
        setDraft(draftFromRates(rates));
      }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Approval rates could not load."); });
    return () => { active = false; };
  }, [attempt]);

  const changed = Boolean(draft && saved && categories.some(({ key }) => draft[key] !== String(saved[key])));

  return <form className="admin-settings-form approval-rates-form" aria-busy={!saved && !error} onSubmit={async (event) => {
    event.preventDefault();
    if (busy || !changed || !draft) return;
    const rates: ApprovalRates = {
      serverSettings: Number(draft.serverSettings),
      building: Number(draft.building),
      organisation: Number(draft.organisation),
      funds: Number(draft.funds),
    };
    setBusy(true);
    setError(undefined);
    try {
      const updated = await updateApprovalRates(rates);
      setSaved(updated);
      setDraft(draftFromRates(updated));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Approval rates could not be saved.");
    } finally {
      setBusy(false);
    }
  }}>
    <fieldset disabled={busy || !draft}>
      {categories.map(({ key, label }) => <label key={key}>{label}
        <span className="approval-rate-input"><input type="number" aria-label={label} min="0" max="100" step="1" required value={draft?.[key] ?? ""}
          onChange={(event) => setDraft((current) => ({ ...current!, [key]: event.target.value }))} /><span>%</span></span>
      </label>)}
      <p>0% applies changes immediately.</p>
    </fieldset>
    <div className="message-actions">
      {!saved && error
        ? <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
        : <button className="primary-button" disabled={busy || !changed}>
          <StableLabel options={["Save approval rates", "Saving…"]}>{busy ? "Saving…" : "Save approval rates"}</StableLabel>
        </button>}
      <MessageSlot className="settings-error">{error}</MessageSlot>
    </div>
  </form>;
}
