const TIME_ZONE = "Asia/Manila";
const ONE_DAY = 24 * 60 * 60 * 1000;

export function today(): string {
	return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
}

export function addDays(date: string, days: number): string {
	return new Date(Date.parse(date) + days * ONE_DAY).toISOString().slice(0, 10);
}

export function daysBetween(start: string, end: string): number {
	return Math.round((Date.parse(end) - Date.parse(start)) / ONE_DAY);
}

export function isRealDate(text: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) {
		return false;
	}
	return addDays(text, 0) === text;
}

export function formatDays(days: number): string {
	return `${days} day${days === 1 ? "" : "s"}`;
}
