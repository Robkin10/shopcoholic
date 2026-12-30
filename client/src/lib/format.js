export const number = new Intl.NumberFormat('en-US');
export const mmk = (value) => number.format(value || 0) + ' MMK';
export const points = (value) => number.format(value || 0) + ' pts';
const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Yangon',
  dateStyle: 'short',
  timeStyle: 'short'
});
export const when = (value) =>
  value ? localTime.format(typeof value === 'string' ? new Date(value.replace(' ', 'T') + 'Z') : value) : '—';
export const dateText = (value) => (value ? value.split('-').reverse().join('/') : '—');
export const pretty = (key) =>
  key
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (s) => s.toUpperCase());
const labels = {
  id: 'ID',
  customer_id: 'Customer ID',
  operator_id: 'Operator ID',
  user_id: 'User ID',
  created_at: 'Date & time',
  raw_amount: 'Gross',
  net_amount: 'Net',
  discount_mmk: 'Discount',
  delta_points: 'Points changed',
  customer_code: 'Customer ID',
  previous_balance: 'Before',
  new_balance: 'After',
  point_balance: 'Points',
  frequency: 'Purchases',
  change: 'Period change',
  balance: 'Closing points',
  note: 'Reason',
  is_active: 'Status',
  earning_threshold: 'Earning threshold',
  discount_per_block: 'Discount per block',
  points_redeemed: 'Redeemed',
  points_earned: 'Earned'
};
export const label = (key) => labels[key] || pretty(key);
export const moneyFields = [
  'raw_amount',
  'net_amount',
  'discount_mmk',
  'gross',
  'net',
  'discounts',
  'discount_per_block',
  'earning_threshold'
];
export function display(key, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (key.endsWith('_at') || ['last_login', 'last_purchase'].includes(key)) return when(v);
  if (['day', 'birthday', 'next_birthday', 'month'].includes(key)) return dateText(v);
  if (moneyFields.includes(key)) return mmk(v);
  if (key === 'is_active') return v ? 'Active' : 'Inactive';
  if (key === 'action' || key === 'status') return pretty(v);
  return typeof v === 'number' && !key.endsWith('id') ? number.format(v) : v;
}
