const BUSINESS_TIME_ZONE = 'Asia/Shanghai';
const BUSINESS_OFFSET = '+08:00';

export function getBusinessDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function getBusinessDayRange(now: Date = new Date()): {
  date: string;
  start: Date;
  end: Date;
} {
  const date = getBusinessDate(now);
  const start = new Date(`${date}T00:00:00${BUSINESS_OFFSET}`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { date, start, end };
}
