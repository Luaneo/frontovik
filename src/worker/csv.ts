import type { CsvRow } from "../shared/admin.ts";
import { HttpError } from "./http.ts";
const bad = (message: string) => new HttpError(400, "bad_request", message);
/** RFC-style quoted cells, escaped quotes, CRLF and Russian Excel delimiters. */
export function parseStudentCsv(input: string): CsvRow[] {
	const text = input.replace(/^\uFEFF/, "");
	const header = text.split(/\r?\n/, 1)[0] ?? "";
	const separator = header.includes(";") ? ";" : ",";
	const records: string[][] = [];
	let row: string[] = [];
	let cell = "";
	let quoted = false;
	let closed = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (quoted) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					cell += '"';
					i++;
				} else {
					quoted = false;
					closed = true;
				}
			} else cell += ch;
			continue;
		}
		if (ch === '"') {
			if (cell || closed) throw bad("Некорректные кавычки в CSV");
			quoted = true;
		} else if (ch === separator) {
			row.push(cell);
			cell = "";
			closed = false;
		} else if (ch === "\n" || ch === "\r") {
			if (ch === "\r" && text[i + 1] === "\n") i++;
			row.push(cell);
			if (row.some((v) => v.trim())) records.push(row);
			row = [];
			cell = "";
			closed = false;
		} else {
			if (closed) throw bad("После кавычек ожидается разделитель");
			cell += ch;
		}
	}
	if (quoted) throw bad("Незакрытые кавычки в CSV");
	row.push(cell);
	if (row.some((v) => v.trim())) records.push(row);
	const headers = records.shift()?.map((v) => v.trim().toLowerCase()) ?? [];
	const loginIndex = headers.indexOf("login"),
		nameIndex = headers.indexOf("fullname");
	if (loginIndex < 0 || nameIndex < 0 || new Set(headers).size !== headers.length)
		throw bad("Заголовок CSV должен содержать login и fullName");
	if (records.length === 0 || records.length > 200)
		throw bad("CSV должен содержать от 1 до 200 студентов");
	const counts = new Map<string, number>();
	for (const r of records) {
		const key = (r[loginIndex] ?? "").trim().toLowerCase();
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return records.map((r, index) => {
		const login = (r[loginIndex] ?? "").trim(),
			fullName = (r[nameIndex] ?? "").trim(),
			errors: string[] = [];
		if (!/^[a-zA-Z0-9._-]{1,100}$/.test(login))
			errors.push("Логин обязателен: латинские буквы, цифры, точка, дефис или подчёркивание");
		if (!fullName || fullName.length > 200) errors.push("ФИО обязательно (до 200 символов)");
		if (r.length !== headers.length) errors.push("Число столбцов не совпадает с заголовком");
		if ((counts.get(login.toLowerCase()) ?? 0) > 1) errors.push("Повтор логина в файле");
		return { line: index + 2, login, fullName, errors };
	});
}
/** Prevent spreadsheet formulas in downloaded credentials. */
export function csvCell(value: string): string {
	return '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : "") + value.replaceAll('"', '""') + '"';
}
