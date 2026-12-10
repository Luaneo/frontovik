import { describe, expect, it } from "vitest";
import { csvCell, parseStudentCsv } from "../src/worker/csv.ts";
describe("student CSV parser", () => {
	it("preserves quoted delimiters, newlines and escaped quotes", () => {
		const rows = parseStudentCsv('login,fullName\r\nstudent,"Иванов, ""Иван"""');
		expect(rows[0]?.errors).toEqual([]);
		expect(rows[0]?.fullName).toBe('Иванов, "Иван"');
	});
	it("accepts BOM and semicolons", () =>
		expect(parseStudentCsv("\uFEFFlogin;fullName\nstudent;Иван")[0]?.login).toBe("student"));
	it("rejects malformed or oversized CSV", () => {
		for (const csv of [
			'login,fullName\nx,"unfinished',
			"unknown,fields\nx,y",
			"login,fullName",
			"login,fullName\n" + Array.from({ length: 201 }, (_, i) => `u${i},Имя`).join("\n"),
		])
			expect(() => parseStudentCsv(csv)).toThrow();
	});
	it("escapes spreadsheet formula prefixes", () => expect(csvCell("=1+1")).toBe('"\'=1+1"'));
});
