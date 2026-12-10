import type { Role } from "./roles.ts";
export interface ManagedUser {
	id: string;
	login: string;
	fullName: string;
	role: Role;
	active: boolean;
	groupId: string | null;
}
export interface ManagedGroup {
	id: string;
	name: string;
	studentIds: string[];
	teacherIds: string[];
	courseIds: string[];
}
export interface ManagementResponse {
	users: ManagedUser[];
	groups: ManagedGroup[];
	courses: { id: string; title: string }[];
}
export interface SaveUserRequest {
	login: string;
	fullName: string;
	role: Role;
	active: boolean;
	password?: string;
}
export interface SaveGroupRequest {
	name: string;
	studentIds: string[];
	teacherIds: string[];
	courseIds: string[];
}
export interface CsvRow {
	line: number;
	login: string;
	fullName: string;
	errors: string[];
}
export interface CsvPreviewResponse {
	id: string;
	rows: CsvRow[];
	valid: boolean;
}
export interface CsvConfirmResponse {
	id: string;
	created: number;
}
export interface CsvDownloadResponse {
	csv: string;
}

/** The largest CSV file the student import accepts, in bytes. */
export const MAX_CSV_BYTES = 200_000;
