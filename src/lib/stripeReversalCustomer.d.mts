export function isStripeReversalEvent(type: string | undefined): boolean;
export function withReversalCustomer<Event>(event: Event, stripe: unknown): Promise<Event>;
