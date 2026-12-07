import {
  activeSnapshot,
  getLimit,
  LicenceClient,
  REFRESH_INTERVAL_MS,
  type CatalogApp,
  type CheckoutIntent,
  type EntitlementSnapshot,
  type HubClient,
  type LicenceStorage,
  type PlayPurchaseIds,
  type PublicLicenceKey,
} from "@pureportal/billing";

export const BILLING_APP = "northstar";
export const HUB_CHECKOUT_CHANNELS = ["web", "msstore"] as const;

export type HubCheckoutChannel = typeof HUB_CHECKOUT_CHANNELS[number];
export type NorthstarEntitlement = "members.unlimited" | "branding" | "registration.policies" | "roles.custom" | "integrations.spotify";
export type HubOffer = CatalogApp["offers"][number];

const MAX_TIMER_MS = 2 ** 31 - 1;

export interface BillingOptions {
  storage: LicenceStorage;
  name: string;
  environment: "live" | "test";
  hub?: HubClient;
  keys?: readonly PublicLicenceKey[];
  now?: () => Date;
}

export class Billing {
  private current: EntitlementSnapshot;
  private readonly listeners = new Set<() => void>();
  private expiryTimer: NodeJS.Timeout | undefined;
  private refreshTimer: NodeJS.Timeout | undefined;

  private constructor(private readonly licence: LicenceClient, private readonly now: () => Date, initial: EntitlementSnapshot) {
    this.current = initial;
    this.scheduleExpiry();
  }

  static async create(options: BillingOptions): Promise<Billing> {
    const now = options.now ?? (() => new Date());
    const licence = new LicenceClient({
      app: BILLING_APP,
      holderType: "installation",
      name: options.name,
      channel: "web",
      environment: options.environment,
      storage: options.storage,
      now,
      ...(options.hub ? { hub: options.hub } : {}),
      ...(options.keys ? { keys: options.keys } : {}),
    });
    return new Billing(licence, now, (await licence.current()).snapshot);
  }

  snapshot(): EntitlementSnapshot {
    return activeSnapshot(BILLING_APP, this.current, this.now());
  }

  has(entitlement: NorthstarEntitlement): boolean {
    return this.snapshot().entitlements.includes(entitlement);
  }

  memberLimit(): number | null {
    return getLimit(BILLING_APP, this.current, "members", this.now());
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(onError: (error: unknown) => void): void {
    const run = () => {
      this.refreshIfRegistered().catch(onError);
    };
    run();
    this.refreshTimer = setInterval(run, REFRESH_INTERVAL_MS.server);
    this.refreshTimer.unref();
  }

  stop(): void {
    clearInterval(this.refreshTimer);
    clearTimeout(this.expiryTimer);
  }

  async refresh(): Promise<EntitlementSnapshot> {
    const state = await this.licence.refresh();
    this.update(state.snapshot);
    return this.snapshot();
  }

  async refreshIfRegistered(): Promise<EntitlementSnapshot> {
    return (await this.licence.current()).holderId ? this.refresh() : this.snapshot();
  }

  async offers(channel: HubCheckoutChannel): Promise<HubOffer[]> {
    const catalog = await this.licence.hub.catalogApp(BILLING_APP, { channel });
    return catalog.web.available ? catalog.offers.filter((offer) => offer.channel === channel && offer.price) : [];
  }

  checkout(offerId: string, channel: HubCheckoutChannel, returnUrl: string): Promise<CheckoutIntent> {
    return this.licence.withCredential(({ credential }) =>
      this.licence.hub.createCheckoutIntent({ offerId, channel, returnUrl, seats: 1 }, credential));
  }

  async checkoutStatus(intentId: string): Promise<CheckoutIntent> {
    const intent = await this.licence.withCredential(({ credential }) => this.licence.hub.checkoutIntent(intentId, credential));
    if (intent.status === "completed") await this.refresh();
    return intent;
  }

  async restore(returnUrl: string): Promise<string> {
    const request = await this.licence.restore(returnUrl);
    return request.url;
  }

  playPurchaseIds(offerId: string | null): Promise<PlayPurchaseIds> {
    return this.licence.withCredential(({ credential }) =>
      this.licence.hub.googlePlayPurchaseIds(offerId === null ? {} : { offerId }, credential));
  }

  private update(snapshot: EntitlementSnapshot): void {
    const before = JSON.stringify(this.snapshot());
    this.current = snapshot;
    this.scheduleExpiry();
    if (JSON.stringify(this.snapshot()) !== before) this.notify();
  }

  private scheduleExpiry(): void {
    clearTimeout(this.expiryTimer);
    const validUntil = this.current.validUntil;
    if (!validUntil) return;
    const delay = validUntil.getTime() - this.now().getTime();
    if (delay <= 0) return;
    this.expiryTimer = setTimeout(() => {
      if (validUntil.getTime() <= this.now().getTime()) this.notify();
      else this.scheduleExpiry();
    }, Math.min(delay, MAX_TIMER_MS));
    this.expiryTimer.unref();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
