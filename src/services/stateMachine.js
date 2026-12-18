/**
 * Full order state machine matching Blueprint Section 8.
 */
const ALL_STATUSES = [
  'CREATED',
  'SEARCHING_PICKER',
  'ASSIGNED',
  'PICKER_ON_THE_WAY',
  'ARRIVED',
  'VERIFIED',
  'WEIGHING',
  'WEIGHT_CONFIRMED',
  'INVOICE_GENERATED',
  'PAYOUT_INITIATED',
  'PAID',
  'COMPLETED',
  'CANCELLED_BY_USER',
  'CANCELLED_BY_PICKER',
  'RESCHEDULED',
  'NO_SHOW',
  'DISPUTED',
  'REJECTED',
];

const ALLOWED_TRANSITIONS = {
  CREATED: ['SEARCHING_PICKER', 'ASSIGNED', 'CANCELLED_BY_USER', 'RESCHEDULED', 'REJECTED'],
  SEARCHING_PICKER: ['ASSIGNED', 'CANCELLED_BY_USER', 'RESCHEDULED', 'REJECTED'],
  ASSIGNED: ['PICKER_ON_THE_WAY', 'SEARCHING_PICKER', 'CANCELLED_BY_USER', 'CANCELLED_BY_PICKER', 'RESCHEDULED'],
  PICKER_ON_THE_WAY: ['ARRIVED', 'CANCELLED_BY_USER', 'CANCELLED_BY_PICKER', 'NO_SHOW'],
  ARRIVED: ['VERIFIED', 'WEIGHING', 'NO_SHOW', 'REJECTED', 'CANCELLED_BY_PICKER'],
  VERIFIED: ['WEIGHING', 'REJECTED', 'DISPUTED'],
  WEIGHING: ['WEIGHT_CONFIRMED', 'DISPUTED', 'REJECTED'],
  WEIGHT_CONFIRMED: ['INVOICE_GENERATED', 'PAID', 'COMPLETED', 'DISPUTED'],
  INVOICE_GENERATED: ['PAYOUT_INITIATED', 'PAID', 'COMPLETED', 'DISPUTED'],
  PAYOUT_INITIATED: ['PAID', 'COMPLETED', 'DISPUTED'],
  PAID: ['COMPLETED', 'DISPUTED'],
  COMPLETED: ['DISPUTED'],
  RESCHEDULED: ['ASSIGNED', 'SEARCHING_PICKER', 'CANCELLED_BY_USER', 'RESCHEDULED'],
  DISPUTED: ['COMPLETED', 'PAID', 'CANCELLED_BY_USER'],
  CANCELLED_BY_USER: [],
  CANCELLED_BY_PICKER: ['SEARCHING_PICKER', 'ASSIGNED'],
  NO_SHOW: ['RESCHEDULED', 'CANCELLED_BY_USER'],
  REJECTED: [],
};

const CUSTOMER_CANCEL_FREE_BEFORE = new Set([
  'CREATED',
  'SEARCHING_PICKER',
  'ASSIGNED',
  'RESCHEDULED',
]);

const STEPPER_STEPS = [
  { key: 'booked', label: 'Booked', statuses: ['CREATED', 'SEARCHING_PICKER', 'RESCHEDULED'] },
  { key: 'assigned', label: 'Assigned', statuses: ['ASSIGNED'] },
  { key: 'on_the_way', label: 'On the Way', statuses: ['PICKER_ON_THE_WAY'] },
  { key: 'arrived', label: 'Arrived', statuses: ['ARRIVED', 'VERIFIED'] },
  { key: 'weighed', label: 'Weighed', statuses: ['WEIGHING', 'WEIGHT_CONFIRMED', 'INVOICE_GENERATED'] },
  { key: 'paid', label: 'Paid', statuses: ['PAYOUT_INITIATED', 'PAID', 'COMPLETED'] },
];

function canTransition(fromStatus, toStatus, actorRole = 'system') {
  if (actorRole === 'admin' && ALL_STATUSES.includes(toStatus)) {
    return true;
  }
  const allowed = ALLOWED_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

function getStepIndex(status) {
  for (let i = STEPPER_STEPS.length - 1; i >= 0; i--) {
    if (STEPPER_STEPS[i].statuses.includes(status)) return i;
  }
  return -1;
}

function getStatusLabel(status) {
  const map = {
    CREATED: 'Booked',
    SEARCHING_PICKER: 'Finding Scrap Hero',
    ASSIGNED: 'Picker Assigned',
    PICKER_ON_THE_WAY: 'On the Way',
    ARRIVED: 'Arrived at Doorstep',
    VERIFIED: 'OTP/QR Verified',
    WEIGHING: 'Digital Weighing',
    WEIGHT_CONFIRMED: 'Weight Confirmed',
    INVOICE_GENERATED: 'Invoice Ready',
    PAYOUT_INITIATED: 'Payout Initiated',
    PAID: 'Paid Instantly',
    COMPLETED: 'Completed',
    CANCELLED_BY_USER: 'Cancelled by You',
    CANCELLED_BY_PICKER: 'Reassigning Picker',
    RESCHEDULED: 'Rescheduled',
    NO_SHOW: 'Missed Visit',
    DISPUTED: 'Under Review (Dispute)',
    REJECTED: 'Rejected (Min Qty / Type)',
  };
  return map[status] || status;
}

module.exports = {
  ALL_STATUSES,
  ALLOWED_TRANSITIONS,
  CUSTOMER_CANCEL_FREE_BEFORE,
  STEPPER_STEPS,
  canTransition,
  getStepIndex,
  getStatusLabel,
};
