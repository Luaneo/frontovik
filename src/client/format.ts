/** Russian plural form: plural(3, ["тест", "теста", "тестов"]) === "теста". */
export function plural(count: number, [one, few, many]: [string, string, string]): string {
	const mod10 = count % 10;
	const mod100 = count % 100;
	if (mod10 === 1 && mod100 !== 11) return one;
	if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
	return many;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** An ISO timestamp as the value of a `datetime-local` input, in the browser's time zone. */
export function toLocalInput(iso: string | null): string {
	if (!iso) return "";
	const d = new Date(iso);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A `datetime-local` value (local time) as an ISO timestamp, or null when empty. */
export function fromLocalInput(value: string): string | null {
	return value ? new Date(value).toISOString() : null;
}

/** «15 декабря 2026, 18:00» in the browser's time zone. */
export function formatDateTime(iso: string): string {
	return new Date(iso).toLocaleString("ru-RU", {
		day: "numeric",
		month: "long",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}
