import { describe, expect, it } from "vite-plus/test";
import {
	hashPassword,
	PASSWORD_ITERATIONS,
	UNUSABLE_PASSWORD_HASH,
	verifyPassword,
} from "../src/worker/auth/password.ts";

describe("password hashing", () => {
	it("verifies the original password and stores the iteration count", async () => {
		const hash = await hashPassword("секрет-123");
		expect(hash.startsWith(`pbkdf2-sha256$${PASSWORD_ITERATIONS}$`)).toBe(true);
		expect(await verifyPassword("секрет-123", hash)).toBe(true);
		expect(await verifyPassword("секрет-124", hash)).toBe(false);
	});

	it("salts every hash", async () => {
		expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
	});

	it("still verifies hashes made with a different iteration count", async () => {
		const hash = await hashPassword("pw", 1000);
		expect(await verifyPassword("pw", hash)).toBe(true);
	});

	it("rejects malformed or out-of-range stored hashes", async () => {
		for (const stored of [
			"",
			"plain-text",
			"md5$1$AAAA$AAAA",
			"pbkdf2-sha256$0$AAAA$AAAA",
			"pbkdf2-sha256$100001$AAAA$AAAA",
			"pbkdf2-sha256$1000$AAAA$AAAA$extra",
		]) {
			expect(await verifyPassword("pw", stored)).toBe(false);
		}
	});

	it("the unusable hash never matches", async () => {
		expect(await verifyPassword("", UNUSABLE_PASSWORD_HASH)).toBe(false);
		expect(await verifyPassword("admin123", UNUSABLE_PASSWORD_HASH)).toBe(false);
	});
});
