import { queryOptions } from "@tanstack/react-query";
import type { CourseOutlineResponse, StudentCoursesResponse } from "../../shared/api.ts";
import { api } from "../api.ts";

export const studentCoursesQuery = queryOptions({
	queryKey: ["student", "courses"],
	queryFn: () => api<StudentCoursesResponse>("/student/courses"),
});

export const studentCourseQuery = (courseId: string) =>
	queryOptions({
		queryKey: ["student", "courses", courseId],
		queryFn: () => api<CourseOutlineResponse>(`/student/courses/${encodeURIComponent(courseId)}`),
	});
