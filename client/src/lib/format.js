export const number = new Intl.NumberFormat('en-US');
export const mmk = (value) => `${number.format(value || 0)} MMK`;
export const points = (value) => `${number.format(value || 0)} pts`;
export const when = (value) => value ? new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
}).format(new Date(`${value}Z`)) : '—';
