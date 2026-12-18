const config = require('../config');

const CITY_MULTIPLIERS = {
  'All Cities': 1.0,
  Lahore: 1.0,
  Karachi: 1.04,
  'Islamabad / Rawalpindi': 1.02,
  Faisalabad: 1.01,
  Sialkot: 1.03,
  Multan: 0.99,
};

function getCityMultiplier(city) {
  return CITY_MULTIPLIERS[city] || 1.0;
}

/**
 * Computes upfront pickup platform fee (PKR).
 * Free when gross estimate meets threshold (e.g. Rs. 2,500+).
 */
function calculatePlatformFee(grossAmount) {
  const gross = Math.max(0, Number(grossAmount) || 0);
  if (gross <= 0) return 0;
  if (gross >= config.PLATFORM_FEE_WAIVE_ABOVE) return 0;
  return config.PLATFORM_FEE_FLAT;
}

/**
 * Applies coupon discount rules (flat or percent with min_order & max_discount).
 * Note: For scrap selling, a coupon acts as an EXTRA BONUS payout on top of scrap value!
 */
function calculateCouponBonus(coupon, grossAmount) {
  if (!coupon || !coupon.is_active) return 0;
  const gross = Math.max(0, Number(grossAmount) || 0);
  const minOrder = Number(coupon.min_order || 0);
  if (gross < minOrder) return 0;

  let bonus = 0;
  if (coupon.type === 'percent') {
    bonus = Math.round((gross * Number(coupon.value)) / 100);
    if (coupon.max_discount !== null && coupon.max_discount !== undefined) {
      bonus = Math.min(bonus, Number(coupon.max_discount));
    }
  } else {
    bonus = Math.round(Number(coupon.value));
  }
  return Math.max(0, bonus);
}

/**
 * Blueprint Rate Lock Rule:
 * Customer gets max(booking_rate_snapshot, current_live_rate) — always in seller's favor.
 */
function applyRateLockMax(snapshotRate, currentLiveRate) {
  const snap = Number(snapshotRate) || 0;
  const live = Number(currentLiveRate) || 0;
  return Math.max(snap, live);
}

/**
 * Blueprint Invoice Full Split Formula:
 * gross_amount = sum(qty * final_rate)
 * net_payout = gross_amount + spare_part_bonus + coupon_bonus - platform_fee - deduction_total
 */
function computeInvoiceSplit({
  lineItems = [],
  sparePartBonus = 0,
  platformFee = 0,
  deductions = [],
  couponBonus = 0,
}) {
  const grossAmount = lineItems.reduce((sum, item) => {
    const qty = Number(item.actualQty ?? item.declaredQty ?? 0);
    const rate = Number(item.finalRate ?? item.rateSnapshot ?? 0);
    return sum + Math.round(qty * rate);
  }, 0);

  const normalizedDeductions = (Array.isArray(deductions) ? deductions : [])
    .filter((d) => d && Number(d.amount) > 0)
    .map((d) => ({
      reason: String(d.reason || 'Moisture / contamination adjustment').trim(),
      amount: Math.round(Number(d.amount)),
    }));

  const deductionTotal = normalizedDeductions.reduce((sum, d) => sum + d.amount, 0);
  const bonus = Math.max(0, Math.round(Number(sparePartBonus) || 0));
  const cBonus = Math.max(0, Math.round(Number(couponBonus) || 0));
  const fee = Math.max(0, Math.round(Number(platformFee) || 0));

  const netPayout = Math.max(0, grossAmount + bonus + cBonus - fee - deductionTotal);

  return {
    grossAmount,
    sparePartBonus: bonus,
    platformFee: fee,
    deductions: normalizedDeductions,
    deductionTotal,
    couponBonus: cBonus,
    netPayout,
  };
}

function formatTimeAgo(isoDate) {
  if (!isoDate) return 'Today';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

module.exports = {
  CITY_MULTIPLIERS,
  getCityMultiplier,
  calculatePlatformFee,
  calculateCouponBonus,
  applyRateLockMax,
  computeInvoiceSplit,
  formatTimeAgo,
};
