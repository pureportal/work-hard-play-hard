import { useCallback, useEffect, useRef, useState } from "react";
import type { PlanState } from "@pureportal/billing-react";
import { fetchPlan } from "../office-api/plan";

let planTabRequested = false;

export function requestPlanTab(): void {
  planTabRequested = true;
}

export function takePlanTabRequest(): boolean {
  const requested = planTabRequested;
  planTabRequested = false;
  return requested;
}

export function useServerPlan(): { plan: PlanState | null; reload: () => void } {
  const [plan, setPlan] = useState<PlanState | null>(null);
  const active = useRef(true);
  const reload = useCallback(() => {
    fetchPlan().then((next) => { if (active.current) setPlan(next); }, () => { if (active.current) setPlan(null); });
  }, []);
  useEffect(() => {
    active.current = true;
    reload();
    window.addEventListener("focus", reload);
    return () => { active.current = false; window.removeEventListener("focus", reload); };
  }, [reload]);
  return { plan, reload };
}

export function hasEntitlement(plan: PlanState | null, entitlement: string): boolean {
  return plan?.entitlements.includes(entitlement) ?? false;
}
