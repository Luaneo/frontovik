/**
 * Password hashing with PBKDF2-SHA256 (Web Crypto). Runs in both the Workers runtime and Node
 * (the local seed script imports it), so it uses only globalThis.crypto, btoa and atob.
 *
 * Stored format: `pbkdf2-sha256$<iterations>$<salt base64>$<hash base64>`. The iteration count is
 * stored per hash, so PASSWORD_ITERATIONS can change without invalidating existing passwords.
 */

const ALGORITHM = "pbkdf2-sha256";
/** Workers rejects PBKDF2 above 100,000 iterations. Lower it if login hits the Free plan CPU limit. */
export const PASSWORD_ITERATIONS = 100_000;
const MAX_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

export async function hashPassword(
	password: string,
	iterations: number = PASSWORD_ITERATIONS,
): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
	const hash = await derive(password, salt, iterations);
	return `${ALGORITHM}$${iterations}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [algorithm, iterationsText, saltText, hashText, ...rest] = stored.split("$");
	if (algorithm !== ALGORITHM || !iterationsText || !saltText || !hashText || rest.length > 0) {
		return false;
	}
	const iterations = Number(iterationsText);
	if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) return false;

	const expected = fromBase64(hashText);
	const actual = await derive(password, fromBase64(saltText), iterations);
	return constantTimeEqual(actual, expected);
}

/**
 * A well-formed hash that matches no password. Login verifies against it when the user does not
 * exist, so response time doesn't reveal which logins are registered.
 */
export const UNUSABLE_PASSWORD_HASH = `${ALGORITHM}$${PASSWORD_ITERATIONS}$${"A".repeat(22)}==$${"A".repeat(43)}=`;

async function derive(
	password: string,
	salt: Uint8Array<ArrayBuffer>,
	iterations: number,
): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(password),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const bits = await crypto.subtle.deriveBits(
		{ name: "PBKDF2", hash: "SHA-256", salt, iterations },
		key,
		HASH_BITS,
	);
	return new Uint8Array(bits);
}

/** Uses the Workers-native constant-time comparison when present (Node lacks it). */
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.byteLength !== b.byteLength) return false;
	const subtle = crypto.subtle as typeof crypto.subtle & {
		timingSafeEqual?: (a: ArrayBufferView, b: ArrayBufferView) => boolean;
	};
	if (typeof subtle.timingSafeEqual === "function") return subtle.timingSafeEqual(a, b);
	let diff = 0;
	for (let i = 0; i < a.byteLength; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
	return diff === 0;
}

function toBase64(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
	try {
		const binary = atob(text);
		return Uint8Array.from(binary, (char) => char.charCodeAt(0));
	} catch {
		return new Uint8Array(0);
	}
}
