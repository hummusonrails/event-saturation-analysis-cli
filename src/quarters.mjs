const QUARTER_RE_A = /^Q([1-4])-(\d{4})$/i;
const QUARTER_RE_B = /^(\d{4})-Q([1-4])$/i;

export function parseQuarter(input) {
  if (typeof input !== "string") {
    throw new Error("invalid quarter format: not a string");
  }
  const a = input.match(QUARTER_RE_A);
  if (a) return { quarter: Number(a[1]), year: Number(a[2]) };
  const b = input.match(QUARTER_RE_B);
  if (b) return { year: Number(b[1]), quarter: Number(b[2]) };
  if (/^Q[5-9]/i.test(input) || /^Q0/i.test(input)) {
    throw new Error(`invalid quarter: ${input}`);
  }
  throw new Error(`invalid quarter format: ${input}`);
}

export function formatQuarter(q) {
  return `${q.year}-Q${q.quarter}`;
}

export function currentQuarter(now = new Date()) {
  const month = now.getUTCMonth() + 1;
  return {
    year: now.getUTCFullYear(),
    quarter: Math.ceil(month / 3),
  };
}

export function trailingQuarters(anchor, n) {
  const result = [];
  let { year, quarter } = anchor;
  for (let i = 0; i < n; i++) {
    result.unshift({ year, quarter });
    quarter -= 1;
    if (quarter === 0) {
      quarter = 4;
      year -= 1;
    }
  }
  return result;
}

export function monthsInQuarter(q) {
  const startMonth = (q.quarter - 1) * 3 + 1;
  const months = [];
  for (let i = 0; i < 3; i++) {
    const m = startMonth + i;
    const lastDay = new Date(Date.UTC(q.year, m, 0)).getUTCDate();
    months.push({
      key: `${q.year}-${String(m).padStart(2, "0")}`,
      from: `${q.year}-${String(m).padStart(2, "0")}-01`,
      to: `${q.year}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
    });
  }
  return months;
}

export function isQuarterClosed(q, now = new Date()) {
  const cur = currentQuarter(now);
  if (q.year < cur.year) return true;
  if (q.year > cur.year) return false;
  return q.quarter < cur.quarter;
}

export function isMonthClosed(month, now = new Date()) {
  const lastDay = new Date(`${month.to}T23:59:59Z`);
  return now > lastDay;
}
