/**
 * Course authoring (teacher) and material reading (student) contracts, ticket #3.
 * Material bodies are Markdown. Raw HTML in them is never rendered (see components/Markdown.tsx).
 */
import type { CourseOutline, CourseSummary } from "./api.ts";

/** A material counts as studied once this share of it has been scrolled into view. */
export const MATERIAL_SCROLL_THRESHOLD = 0.9;

/** Largest file a teacher may attach (Workers KV allows 25 MiB per value). */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Types shown inline (in <img> or a browser tab). Everything else downloads as an attachment. */
export const INLINE_IMAGE_TYPES = [
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
	"image/avif",
	"image/svg+xml",
] as const;

export function isInlineImage(contentType: string): boolean {
	return (INLINE_IMAGE_TYPES as readonly string[]).includes(contentType);
}

export interface MaterialFile {
	id: string;
	name: string;
	contentType: string;
	size: number;
	/** Same-origin download URL; put it into Markdown as an image or a link. */
	url: string;
}

/** The URL a file is served from. The name is only for readable links; the id decides. */
export function fileUrl(id: string, name: string): string {
	return `/api/files/${encodeURIComponent(id)}/${encodeURIComponent(name)}`;
}

// ---- teacher: authoring -----------------------------------------------------------------------

export interface CreateCourseRequest {
	title: string;
	description: string;
}

export interface CreateCourseResponse {
	course: CourseSummary;
}

export type UpdateCourseRequest = CreateCourseRequest;

export interface AuthoringGroup {
	id: string;
	name: string;
	/** The course is assigned to this group. */
	assigned: boolean;
}

/** Everything the course editor needs. Only the owning teacher gets it. */
export interface CourseAuthoringResponse {
	/** Includes unpublished items. */
	course: CourseOutline;
	/** The groups this teacher teaches (the only ones they may assign the course to). */
	groups: AuthoringGroup[];
}

export interface SetCourseGroupsRequest {
	/** The full set of this teacher's groups that should have the course. */
	groupIds: string[];
}

export interface TitleRequest {
	title: string;
}

export interface CreatedResponse {
	id: string;
}

export type MoveDirection = "up" | "down";

export interface MoveRequest {
	direction: MoveDirection;
}

export interface UpdateItemRequest {
	title?: string;
	published?: boolean;
}

export interface MaterialDraft {
	id: string;
	courseId: string;
	moduleId: string;
	title: string;
	body: string;
	published: boolean;
	files: MaterialFile[];
}

export interface MaterialEditorResponse {
	material: MaterialDraft;
}

export interface SaveMaterialRequest {
	title: string;
	body: string;
	published: boolean;
}

export interface UploadFileResponse {
	file: MaterialFile;
}

// ---- student: reading -------------------------------------------------------------------------

export interface StudentMaterial {
	id: string;
	courseId: string;
	title: string;
	body: string;
	/** Attachments that are not inline images (images are shown in the text). */
	attachments: MaterialFile[];
}

export interface StudentMaterialResponse {
	material: StudentMaterial;
	/** The student has already studied it. */
	completed: boolean;
}

export interface CompleteMaterialResponse {
	completed: true;
}
