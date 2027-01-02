import type Stripe from 'stripe';

export type CapacityPackageChangeContext = {
  workspaceId: string;
  livemode?: boolean;
  startPriceCoupon?: string | null;
  customerId: string;
  subscriptionId: string;
  currentPackage: string;
  currentPrice: string;
  cancellationPending: boolean;
  cancellationIntent: { id: string; desired: boolean; startsAt: number; effectiveAt: number } | null;
  previousScheduleId: string | null;
  previousRequestId: string | null;
  change: {
    id: string;
    fromPrice: string;
    toPrice: string;
    toPackage: string;
    status: 'preparing' | 'scheduled' | 'withdrawing';
    startsAt: number;
    effectiveAt: number;
    scheduleId: string | null;
    createdAt: number;
  } | null;
};

type Input = {
  stripe: Stripe;
  target: CapacityPackageChangeContext;
  persist: (action: string, request: string, schedule: string) => Promise<unknown>;
  allowed: () => boolean;
  clock?: () => number;
};

export function scheduleCapacityPackageChange(input: Input): Promise<'scheduled'>;
export function withdrawCapacityPackageChange(input: Input): Promise<'withdrawn'>;
export function setCapacityCancellation(input: Omit<Input,'persist'> & { desired: boolean }): Promise<void>;
