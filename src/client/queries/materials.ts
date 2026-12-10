import { queryOptions } from "@tanstack/react-query";
import type {
	CourseAuthoringResponse,
	MaterialEditorResponse,
	StudentMaterialResponse,
} from "../../shared/materials.ts";
import { api } from "../api.ts";

const id = encodeURIComponent;

/** Course editor data; the owning teacher only (others get 404). */
export const courseAuthoringQuery = (courseId: string) =>
	queryOptions({
		queryKey: ["teacher", "courses", courseId, "authoring"],
		queryFn: () => api<CourseAuthoringResponse>(`/teacher/courses/${id(courseId)}/authoring`),
	});

export const materialEditorQuery = (itemId: string) =>
	queryOptions({
		queryKey: ["teacher", "materials", itemId],
		queryFn: () => api<MaterialEditorResponse>(`/teacher/materials/${id(itemId)}`),
	});

/** Reading a material also records that the student opened it (once). */
export const studentMaterialQuery = (itemId: string) =>
	queryOptions({
		queryKey: ["student", "materials", itemId],
		queryFn: () => api<StudentMaterialResponse>(`/student/materials/${id(itemId)}`),
	});
