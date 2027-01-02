import { hasOnlyCapacityStartPriceDiscount } from './capacityStartPricePolicy.mjs';

const deny = () => { throw Error('capacity_package_change_unavailable'); };
const id = value => typeof value === 'string' ? value : value?.id;
const scheduleId = value => typeof value === 'string' && /^sub_sched_[A-Za-z0-9_]+$/u.test(value);
const noValues = value => value == null || (Array.isArray(value) && value.length === 0);
const selfTax = value => !value || (value.type === 'self' && !value.account);

function exactSubscription(subscription, target, change, allowCancellation = false) {
  const [item] = subscription?.items?.data ?? [];
  if (subscription?.object !== 'subscription' || subscription.livemode !== (target.livemode ?? false) ||
    subscription.id !== target.subscriptionId || id(subscription.customer) !== target.customerId ||
    subscription.metadata?.workspace_id !== target.workspaceId || subscription.status !== 'active' ||
    typeof subscription.cancel_at_period_end !== 'boolean' ||
    (!allowCancellation && (subscription.cancel_at_period_end || subscription.cancel_at !== null)) ||
    (allowCancellation && subscription.cancel_at !== null &&
      (!subscription.cancel_at_period_end || subscription.cancel_at !== change.effectiveAt)) || subscription.pending_update ||
    subscription.pause_collection || subscription.collection_method !== 'charge_automatically' ||
    subscription.currency !== 'eur' || subscription.items?.has_more !== false || subscription.items.data.length !== 1 ||
    item.quantity !== 1 || id(item.price) !== change.fromPrice || item.price?.livemode !== (target.livemode ?? false) ||
    item.current_period_start !== change.startsAt || item.current_period_end !== change.effectiveAt ||
    // A start-price customer can always cancel. A package change would carry the
    // discount into another package, so it stays closed while the discount runs.
    !hasOnlyCapacityStartPriceDiscount(subscription.discounts, allowCancellation ? target.startPriceCoupon : null) ||
    !noValues(subscription.default_tax_rates) ||
    subscription.transfer_data || subscription.on_behalf_of || subscription.application_fee_percent ||
    !noValues(item.discounts) || !noValues(item.tax_rates) || item.billing_thresholds ||
    subscription.automatic_tax?.enabled !== true || !selfTax(subscription.automatic_tax.liability)) deny();
  return subscription;
}

function exactSchedule(schedule, target, expectedId) {
  if (schedule?.object !== 'subscription_schedule' || schedule.livemode !== (target.livemode ?? false) ||
    !scheduleId(schedule.id) || (expectedId !== null && schedule.id !== expectedId) ||
    id(schedule.customer) !== target.customerId || schedule.application || schedule.customer_account ||
    id(schedule.subscription ?? schedule.released_subscription) !== target.subscriptionId) deny();
  return schedule;
}

function phaseHasPrice(phase, price) {
  return phase?.items?.length === 1 && id(phase.items[0].price) === price && phase.items[0].quantity === 1;
}

function exactFuture(schedule, change) {
  const [current, next] = schedule.phases;
  return schedule.status === 'active' && schedule.end_behavior === 'release' &&
    schedule.metadata?.fanmind_capacity_change === change.id && schedule.phases.length === 2 &&
    schedule.current_phase?.end_date === change.effectiveAt && current.start_date===schedule.current_phase.start_date &&
    current.end_date === change.effectiveAt && next.start_date === change.effectiveAt &&
    phaseHasPrice(current,change.fromPrice) && phaseHasPrice(next,change.toPrice) &&
    current.proration_behavior === 'none' && next.proration_behavior === 'none' &&
    next.automatic_tax?.enabled === true && selfTax(next.automatic_tax.liability) &&
    next.collection_method === 'charge_automatically';
}

function scheduleUpdate(schedule, change, subscription) {
  const [current] = schedule.phases;
  if (schedule.status !== 'active' || schedule.end_behavior !== 'release' || schedule.phases.length !== 1 ||
    schedule.metadata?.fanmind_capacity_change || schedule.current_phase?.start_date !== current.start_date ||
    current.start_date > change.startsAt || !phaseHasPrice(current,change.fromPrice) || current.trial ||
    (current.trial_end && current.trial_end > change.startsAt) || !noValues(current.add_invoice_items) ||
    !noValues(current.discounts) || !noValues(current.default_tax_rates) ||
    current.billing_thresholds || current.application_fee_percent || current.on_behalf_of || current.transfer_data ||
    !selfTax(current.automatic_tax?.liability) || current.items[0].billing_thresholds || !noValues(current.items[0].tax_rates) ||
    !noValues(current.items[0].discounts)) deny();
  const paymentMethod=id(subscription.default_payment_method);
  const currentInvoiceSettings=current.invoice_settings;
  if (currentInvoiceSettings?.issuer && currentInvoiceSettings.issuer.type!=='self') deny();
  const accountTaxIds=currentInvoiceSettings?.account_tax_ids?.map(id);
  const common = {
    automatic_tax:{enabled:true}, collection_method:'charge_automatically', currency:'eur', proration_behavior:'none',
    ...(paymentMethod ? {default_payment_method:paymentMethod} : {}),
    ...(current.description ? {description:current.description} : {}),
    ...(accountTaxIds?.length ? {invoice_settings:{account_tax_ids:accountTaxIds}} : {}),
  };
  return {
    end_behavior:'release', proration_behavior:'none', metadata:{fanmind_capacity_change:change.id},
    phases:[
      {...common,start_date:current.start_date,end_date:change.effectiveAt, items:[{price:change.fromPrice,quantity:1}],
        ...(current.metadata ? {metadata:current.metadata} : {})},
      {...common,start_date:change.effectiveAt,duration:{interval:'month',interval_count:1},
        items:[{price:change.toPrice,quantity:1}]},
    ],
  };
}

async function releaseAppliedSchedule(stripe, target, change, allowed) {
  const previous = exactSchedule(await stripe.subscriptionSchedules.retrieve(target.previousScheduleId),target,target.previousScheduleId);
  const last = previous.phases.at(-1);
  if (previous.status!=='active' || previous.end_behavior!=='release' ||
    previous.metadata?.fanmind_capacity_change!==target.previousRequestId || !phaseHasPrice(last,change.fromPrice) ||
    last.start_date!==change.startsAt || last.end_date!==change.effectiveAt ||
    previous.current_phase?.start_date!==last.start_date || previous.current_phase.end_date!==last.end_date || !allowed()) deny();
  await stripe.subscriptionSchedules.release(previous.id,{preserve_cancel_date:true},
    {idempotencyKey:`fanmind:capacity-change:${change.id}:detach-prior`});
}

// Every provider mutation uses an idempotency key derived from the durable DB
// intent. The create retry retrieves the same Stripe response when a first
// response was lost. After the bounded retry window defer to reconciliation.
export async function scheduleCapacityPackageChange({ stripe, target, persist, allowed, clock = Date.now }) {
  const change = target.change;
  if (change?.status === 'scheduled') return 'scheduled';
  const now = Math.floor(clock()/1000);
  if (!change || change.status !== 'preparing' || change.fromPrice !== target.currentPrice ||
    !Number.isSafeInteger(change.createdAt) || now<change.createdAt || now-change.createdAt>12*3600 ||
    now+120>=change.effectiveAt || !allowed()) deny();
  let sub = exactSubscription(await stripe.subscriptions.retrieve(target.subscriptionId), target, change);
  let schedule;
  if (change.scheduleId) {
    if (id(sub.schedule) !== change.scheduleId) deny();
    schedule = exactSchedule(await stripe.subscriptionSchedules.retrieve(change.scheduleId), target, change.scheduleId);
  } else {
    if (!allowed()) deny();
    if (sub.schedule && id(sub.schedule)===target.previousScheduleId) {
      await releaseAppliedSchedule(stripe,target,change,allowed);
      sub = exactSubscription(await stripe.subscriptions.retrieve(target.subscriptionId),target,change);
    }
    // A provider idempotency replay may return the schedule already attached
    // by this intent. An unrelated attached schedule cannot be adopted.
    schedule = exactSchedule(await stripe.subscriptionSchedules.create({from_subscription:target.subscriptionId},
      {idempotencyKey:`fanmind:capacity-change:${change.id}:create`}), target, null);
    if (sub.schedule && id(sub.schedule) !== schedule.id) deny();
    await persist('bind',change.id,schedule.id);
  }
  if (!exactFuture(schedule,change)) {
    const params = scheduleUpdate(schedule,change,sub);
    if (!allowed() || Math.floor(clock()/1000)+120>=change.effectiveAt) deny();
    await stripe.subscriptionSchedules.update(schedule.id,params,
      {idempotencyKey:`fanmind:capacity-change:${change.id}:update`});
    schedule = exactSchedule(await stripe.subscriptionSchedules.retrieve(schedule.id),target,schedule.id);
  }
  if (!exactFuture(schedule,change)) deny();
  await persist('schedule',change.id,schedule.id);
  return 'scheduled';
}

export async function withdrawCapacityPackageChange({ stripe, target, persist, allowed, clock = Date.now }) {
  const change = target.change;
  if (!change || change.status !== 'withdrawing' || !scheduleId(change.scheduleId) || !allowed()) deny();
  let schedule = exactSchedule(await stripe.subscriptionSchedules.retrieve(change.scheduleId),target,change.scheduleId);
  if (schedule.status !== 'released') {
    exactSubscription(await stripe.subscriptions.retrieve(target.subscriptionId),target,change);
    if (!exactFuture(schedule,change) || !allowed() || Math.floor(clock()/1000)+120>=change.effectiveAt) deny();
    await stripe.subscriptionSchedules.release(schedule.id,{preserve_cancel_date:true},
      {idempotencyKey:`fanmind:capacity-change:${change.id}:release`});
    schedule=exactSchedule(await stripe.subscriptionSchedules.retrieve(schedule.id),target,change.scheduleId);
  }
  if (schedule.status !== 'released' || schedule.metadata?.fanmind_capacity_change !== change.id ||
    !Number.isSafeInteger(schedule.released_at) || schedule.released_at>=change.effectiveAt) deny();
  await persist('withdrawn',change.id,schedule.id);
  return 'withdrawn';
}

export async function setCapacityCancellation({ stripe, target, desired, allowed, clock = Date.now }) {
  const intent=target.cancellationIntent;
  if (target.change || !allowed()) deny();
  if (!intent && target.cancellationPending===desired) return;
  const canWrite = () => allowed() && Math.floor(clock()/1000)+120<intent.effectiveAt;
  if (!intent || intent.desired!==desired || !canWrite()) deny();
  const change={...intent,fromPrice:target.currentPrice};
  const read = async () => exactSubscription(await stripe.subscriptions.retrieve(target.subscriptionId,{expand:['discounts']}),target,change,true);
  let subscription=await read();
  if (subscription.schedule && id(subscription.schedule)!==target.previousScheduleId) deny();
  if (subscription.cancel_at_period_end===desired) return;
  if (subscription.schedule) {
    await releaseAppliedSchedule(stripe,target,change,canWrite);
    subscription=await read();
    if (subscription.schedule) deny();
  }
  if (subscription.cancel_at_period_end!==desired) {
    if (!canWrite()) deny();
    await stripe.subscriptions.update(target.subscriptionId,{cancel_at_period_end:desired,proration_behavior:'none'},
      {idempotencyKey:`fanmind:capacity-cancellation:${intent.id}`});
    subscription=await read();
  }
  if (subscription.schedule || subscription.cancel_at_period_end!==desired || (!desired&&subscription.cancel_at!==null)) deny();
}
