// The business runs on India time (Asia/Kolkata). Use these helpers for any
// date or time the customer or admin sees, so results do not depend on the
// device's own time zone or on UTC.
const IST = 'Asia/Kolkata';

// Today's (or the given moment's) calendar date in IST, as YYYY-MM-DD.
export const istDate = (value = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(value instanceof Date ? value : new Date(value));

// A date and time in IST for display, e.g. 31/12/2026, 10:45:12 pm.
export const istDateTime = value =>
  value ? new Date(value).toLocaleString('en-IN', { timeZone: IST }) : '';

// A calendar date in IST for display, e.g. 31/12/2026.
export const istDisplayDate = value =>
  value ? new Date(value).toLocaleDateString('en-IN', { timeZone: IST }) : '';
