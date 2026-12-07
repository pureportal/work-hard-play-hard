import type { MouseEvent } from "react";
import { useBillingLinks, useCheckout, useOffers, usePlan, useRestore } from "@pureportal/billing-react";
import type { ChannelOffer } from "@pureportal/billing-catalog";
import { billingSource } from "../../billing/billing-source";
import { hubCheckoutChannel } from "../../billing/billing-channel";

function planName(plan: string): string {
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

function priceLabel(offer: ChannelOffer): string {
  const amount = new Intl.NumberFormat(undefined, {
    style: "currency", currency: offer.price.currency, minimumFractionDigits: offer.price.amountMinor % 100 === 0 ? 0 : 2,
  }).format(offer.price.amountMinor / 100);
  return offer.interval ? `${amount} / ${offer.interval}` : `${amount} lifetime`;
}

function openExternal(event: MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
  billingSource.open(event.currentTarget.href);
}

export function PlanSettings({ onChange }: { onChange: () => void }) {
  const plan = usePlan(billingSource);
  const offers = useOffers(billingSource);
  const links = useBillingLinks(billingSource.app, billingSource.channel);
  const hubChannel = hubCheckoutChannel(billingSource.channel);
  const changed = () => { plan.reload(); onChange(); };
  const checkout = useCheckout(billingSource, { onCompleted: changed });
  const restore = useRestore(billingSource, { onRestored: changed });
  const busy = checkout.status === "starting" || checkout.status === "waiting" || restore.status === "starting";
  const paid = plan.data !== null && plan.data.plan !== "free";
  const manage = links.plan ?? links.manage;
  const failure = [plan.error, offers.error, checkout.error, restore.error].find(Boolean);

  return <section className="settings-section plan-settings">
    <h3>Plan</h3>
    {plan.data && <p className="plan-current">{planName(plan.data.plan)}</p>}
    {!paid && hubChannel && offers.data?.map((offer) => <div className="plan-offer" key={offer.offerId}>
      <span>{planName(offer.plan)} · {priceLabel(offer)}</span>
      <button type="button" className="primary-button" disabled={busy} onClick={() => void checkout.start(offer.offerId)}>Upgrade</button>
    </div>)}
    <div className="plan-actions">
      {paid && manage && <a className="secondary-button" href={manage} onClick={openExternal}>Manage plan</a>}
      {paid && links.cancel && <a className="secondary-button" href={links.cancel} onClick={openExternal}>Cancel subscription</a>}
      {hubChannel && <button type="button" className="secondary-button" disabled={busy} onClick={() => void restore.restore()}>Restore purchase</button>}
    </div>
    {failure instanceof Error && <p className="plan-error" role="alert">{failure.message}</p>}
    <nav className="plan-legal" aria-label="Legal">
      <a href={links.legal.terms} onClick={openExternal}>Terms</a>
      <a href={links.legal.privacy} onClick={openExternal}>Privacy</a>
      <a href={links.legal.eula} onClick={openExternal}>EULA</a>
    </nav>
  </section>;
}
