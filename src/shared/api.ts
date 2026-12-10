/**
 * Request/response shapes shared by the Worker and the React client.
 * Every endpoint's success body is one of these types; every error body is ApiErrorBody.
 */
import type { Role } from "./roles.ts";

export type ErrorCode =
	| "bad_request"
	| "unauthenticated"
	| "invalid_credentials"
	| "account_disabled"
	| "forbidden"
	| "not_found"
	| "conflict"
	| "payload_too_large"
	| "too_many_requests"
	| "unavailable"
	| "internal";

export interface ApiErrorBody {
	error: { code: ErrorCode; message: string };
}

// ---- auth -------------------------------------------------------------------------------------

export interface CurrentUser {
	id: string;
	login: string;
	fullName: string;
	role: Role;
}

export interface LoginRequest {
	login: string;
	password: string;
}

export interface MeResponse {
	user: CurrentUser;
}

// ---- course outline ---------------------------------------------------------------------------

export type ItemKind = "material" | "test";

export interface CourseSummary {
	id: string;
	title: string;
	description: string;
}

export interface OutlineItem {
	id: string;
	kind: ItemKind;
	title: string;
	position: number;
	published: boolean;
}

export interface OutlineModule {
	id: string;
	title: string;
	position: number;
	items: OutlineItem[];
}

export interface CourseOutline extends CourseSummary {
	modules: OutlineModule[];
}

export interface CourseOutlineResponse {
	course: CourseOutline;
}

// ---- student ----------------------------------------------------------------------------------

export interface StudentCoursesResponse {
	courses: CourseSummary[];
}

// ---- teacher ----------------------------------------------------------------------------------

export interface TeacherGroup {
	id: string;
	name: string;
	studentCount: number;
	courses: CourseSummary[];
}

export interface TeacherOverviewResponse {
	groups: TeacherGroup[];
	/** Courses this teacher is responsible for (may edit). */
	ownedCourses: CourseSummary[];
}

// ---- admin ------------------------------------------------------------------------------------

export interface AdminGroupRow {
	id: string;
	name: string;
	studentCount: number;
	teacherNames: string[];
	courseTitles: string[];
}

export interface AdminCourseRow {
	id: string;
	title: string;
	ownerName: string;
	groupCount: number;
}

export interface AdminOverviewResponse {
	userCounts: Record<Role, number>;
	groups: AdminGroupRow[];
	courses: AdminCourseRow[];
}
