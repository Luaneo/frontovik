import { notFound } from "@tanstack/react-router";
import type { ApiErrorBody, ErrorCode } from "../shared/api.ts";

export class ApiError extends Error {
	readonly status: number;
	readonly code: ErrorCode;

	constructor(status: number, code: ErrorCode, message: string) {
		super(message);
		this.status = status;
		this.code = code;
	}
}

/** Calls the Worker API (POST when there is a body, unless `method` says otherwise). Paths are relative to /api. Throws ApiError on non-2xx. */
export function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
	return send<T>(path, {
		method: init.method ?? (init.body === undefined ? "GET" : "POST"),
		headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
		body: init.body === undefined ? undefined : JSON.stringify(init.body),
	});
}

/** Uploads one file as the raw request body (the server reads its name from X-File-Name). */
export function apiUpload<T>(path: string, file: File): Promise<T> {
	return send<T>(path, {
		method: "POST",
		headers: {
			"Content-Type": file.type || "application/octet-stream",
			"X-File-Name": encodeURIComponent(file.name),
		},
		body: file,
	});
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
	let response: Response;
	try {
		response = await fetch(`/api${path}`, { ...init, credentials: "same-origin" });
	} catch {
		throw new ApiError(0, "internal", "Нет соединения с сервером");
	}
	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
		throw new ApiError(
			response.status,
			body?.error.code ?? "internal",
			body?.error.message ?? "Не удалось выполнить запрос",
		);
	}
	if (response.status === 204) return undefined as T;
	return (await response.json()) as T;
}

/** For route loaders: turns an API 404 into the router's notFound(), so the page shows «не найдено». */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
	try {
		return await promise;
	} catch (error) {
		if (error instanceof ApiError && error.status === 404) throw notFound();
		throw error;
	}
}
