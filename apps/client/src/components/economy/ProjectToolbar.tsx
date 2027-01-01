import { Coins, PencilRuler } from "lucide-react";
import { useId } from "react";
import { MessageSlot } from "../MessageSlot";
import { StableLabel } from "../StableLabel";
import { availablePublicMoney, projectRequiredMoney, type BuildProject, type PublicEconomy } from "@workhard/shared";
import "../../public-economy.css";

export function ProjectToolbar({ economy, fundId, project, title, onTitleChange, pending, reviewing, stale = false, conflicts = [], overlap = false, editing = false, error, onSubmit, onDiscard }: {
  economy: PublicEconomy; fundId: string;
  project: BuildProject | undefined; pending: boolean; reviewing: boolean;
  title: string; onTitleChange: (title: string) => void;
  stale?: boolean;
  conflicts?: string[]; overlap?: boolean; editing?: boolean; error?: string | undefined;
  onSubmit: (title: string) => void; onDiscard: () => void;
}) {
  const formId = useId();
  const visibleError = reviewing ? undefined : error;
  const shortfall = project ? Math.max(0, projectRequiredMoney(project) - availablePublicMoney(economy, fundId)) : 0;
  const proposalLabel = editing ? "Submit revision" : "Propose project";
  return <section className="project-toolbar" aria-label={reviewing ? "Project review" : "Shared building"}>
    {project && <>
      {!reviewing && project.quote.requiresApproval && <label>Project name<input form={formId} value={title} maxLength={80} onChange={(event) => onTitleChange(event.target.value)} /></label>}
      <div className="project-quote"><strong><Coins size={17} />Shared funds · {projectRequiredMoney(project).toLocaleString()} coins</strong>
        <span>Purchases {project.quote.cost} · Refund {project.quote.refund}</span></div>
      <div className="message-stack">
        <MessageSlot className="is-bounded" lines={2}>{visibleError}</MessageSlot>
        <MessageSlot className="is-bounded" role="status" lines={2}>{visibleError ? null
          : conflicts.length > 0 ? `${overlap ? "Overlaps" : "Conflicts"}: ${conflicts.join(", ")}. ${reviewing ? "The creator must edit the draft." : "Move or remove these items."}`
          : stale && !reviewing ? "Make a change before submitting."
          : shortfall > 0 && !reviewing ? `Needs ${shortfall.toLocaleString()} more coins to apply.` : null}</MessageSlot>
      </div>
    </>}
    <div className="project-footer">
      <div className="fund-totals"><span>Available <strong>{availablePublicMoney(economy, fundId).toLocaleString()}</strong></span>
        {project && (reviewing || project.quote.structural || editing) && <span className="project-state"><PencilRuler size={16} />{reviewing ? "Proposal" : editing ? "Edit draft" : "Draft"}</span>}</div>
      {!project ? <MessageSlot className="is-bounded" lines={2}>{visibleError}</MessageSlot> : reviewing ? <button className="secondary-button" onClick={onDiscard}>Back to proposals</button> : <form id={formId} className="economy-actions" onSubmit={(event) => {
        event.preventDefault(); onSubmit(title.trim() || "Building project");
      }}>
        <button className="secondary-button" type="button" disabled={pending} onClick={onDiscard}>Discard</button>
        <button className="primary-button" disabled={pending || stale || conflicts.length > 0 || !project.quote.requiresApproval && shortfall > 0}><StableLabel options={["Submitting…", "Apply changes", proposalLabel]}>{pending ? "Submitting…" : project.quote.requiresApproval ? proposalLabel : "Apply changes"}</StableLabel></button>
      </form>}
    </div>
  </section>;
}
