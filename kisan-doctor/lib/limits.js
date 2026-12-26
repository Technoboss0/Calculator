// Keeps one person, or a sudden crowd, from using up the free Google limit.
// Counts live in memory only and reset when the app restarts.
const HOUR = 3_600_000;

export function createLimiter({ perPersonHourly = Infinity, daily = Infinity }, now = Date.now) {
  let people = new Map();
  let hour, day, today;
  // Returns null when allowed, otherwise the error to show.
  return function check(person) {
    const h = Math.floor(now() / HOUR);
    const d = Math.floor(h / 24);
    if (h !== hour) { hour = h; people = new Map(); }
    if (d !== day) { day = d; today = 0; }
    const used = people.get(person) ?? 0;
    if (used >= perPersonHourly) return "limit";
    if (today >= daily) return "busy";
    people.set(person, used + 1);
    today++;
    return null;
  };
}
