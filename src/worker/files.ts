/**
 * Storage for files attached to materials. Bytes live in the FILES KV namespace (key = file id);
 * the material_files table holds the name, type, size and owning item, which access rules use.
 * This module is the only code that touches FILES, so moving to R2 later changes only this file.
 */
import { fileUrl, type MaterialFile } from "../shared/materials.ts";

export interface FileRow {
	id: string;
	item_id: string;
	name: string;
	content_type: string;
	size: number;
}

export function toMaterialFile(row: FileRow): MaterialFile {
	return {
		id: row.id,
		name: row.name,
		contentType: row.content_type,
		size: row.size,
		url: fileUrl(row.id, row.name),
	};
}

export async function listItemFiles(db: D1Database, itemId: string): Promise<FileRow[]> {
	const { results } = await db
		.prepare(
			`SELECT id, item_id, name, content_type, size FROM material_files
			 WHERE item_id = ? ORDER BY created_at, id`,
		)
		.bind(itemId)
		.all<FileRow>();
	return results;
}

export function putFileBytes(env: Env, id: string, bytes: ArrayBuffer): Promise<void> {
	return env.FILES.put(id, bytes);
}

export function readFileBytes(env: Env, id: string): Promise<ReadableStream | null> {
	return env.FILES.get(id, "stream");
}

/** Call after the DB rows are gone, so a failure here leaves only unreachable bytes behind. */
export async function deleteFileBytes(env: Env, ids: readonly string[]): Promise<void> {
	await Promise.all(ids.map((id) => env.FILES.delete(id)));
}

/** Lower-cased "type/subtype" without parameters, or a safe default for anything odd. */
export function normalizeContentType(header: string | undefined): string {
	const type = (header ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
	return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(type)
		? type
		: "application/octet-stream";
}
