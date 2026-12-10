import type { Context, ErrorHandler, NotFoundHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import type { ApiErrorBody, ErrorCode } from "../shared/api.ts";
import type { AppEnv } from "./types.ts";

/** Throw from any handler or middleware; errorHandler turns it into an ApiErrorBody response. */
export class HttpError extends Error {
	readonly status: ContentfulStatusCode;
	readonly code: ErrorCode;

	constructor(status: ContentfulStatusCode, code: ErrorCode, message: string) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

export const unauthenticated = (): HttpError =>
	new HttpError(401, "unauthenticated", "Требуется вход в систему");

export const forbidden = (message = "Недостаточно прав"): HttpError =>
	new HttpError(403, "forbidden", message);

/**
 * Use for resources that exist but the user may not see, as well as for missing ones,
 * so responses don't reveal what exists.
 */
export const notFound = (message = "Не найдено"): HttpError =>
	new HttpError(404, "not_found", message);

/** The action clashes with existing data, e.g. deleting something students already studied. */
export const conflict = (message: string): HttpError => new HttpError(409, "conflict", message);

export function errorBody(code: ErrorCode, message: string): ApiErrorBody {
	return { error: { code, message } };
}

const MAX_JSON_BYTES = 1_000_000;

/** Parses and validates a JSON body. Malformed or invalid input becomes a 400. */
export async function readJson<Schema extends z.ZodType>(
	c: Context<AppEnv>,
	schema: Schema,
): Promise<z.infer<Schema>> {
	const length = Number(c.req.header("Content-Length") ?? "0");
	if (length > MAX_JSON_BYTES) {
		throw new HttpError(413, "payload_too_large", "Слишком большой запрос");
	}
	let raw: unknown;
	try {
		raw = await c.req.json();
	} catch {
		throw new HttpError(400, "bad_request", "Тело запроса должно быть в формате JSON");
	}
	const parsed = schema.safeParse(raw);
	if (!parsed.success) {
		// Our own refinements carry a Russian message for the user; zod's built-in ones don't.
		const custom = parsed.error.issues.find((issue) => issue.code === "custom");
		throw new HttpError(400, "bad_request", custom?.message ?? "Некорректные данные запроса");
	}
	return parsed.data;
}

export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
	if (err instanceof HttpError) {
		return c.json(errorBody(err.code, err.message), err.status);
	}
	console.error(
		JSON.stringify({
			level: "error",
			message: "Unhandled error",
			method: c.req.method,
			path: c.req.path,
			error: err.message,
			stack: err.stack,
		}),
	);
	return c.json(errorBody("internal", "Внутренняя ошибка сервера"), 500);
};

export const notFoundHandler: NotFoundHandler<AppEnv> = (c) =>
	c.json(errorBody("not_found", "Маршрут не найден"), 404);
