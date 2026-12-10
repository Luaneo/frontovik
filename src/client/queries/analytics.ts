import { queryOptions } from "@tanstack/react-query";
import type {
	DashboardResponse,
	GamificationResponse,
	GroupResultsResponse,
	StudentProgressResponse,
} from "../../shared/analytics.ts";
import { api } from "../api.ts";

export const studentProgressQuery = (courseId: string) =>
	queryOptions({
		queryKey: ["student", "courses", courseId, "progress"],
		queryFn: () =>
			api<StudentProgressResponse>(`/student/courses/${encodeURIComponent(courseId)}/progress`),
	});
export const gamificationQuery = queryOptions({
	queryKey: ["student", "gamification"],
	queryFn: () => api<GamificationResponse>("/student/gamification"),
});
export const groupResultsQuery = (groupId: string, courseId: string) =>
	queryOptions({
		queryKey: ["teacher", "groups", groupId, "courses", courseId, "results"],
		queryFn: () =>
			api<GroupResultsResponse>(
				`/teacher/groups/${encodeURIComponent(groupId)}/courses/${encodeURIComponent(courseId)}/results`,
			),
	});
export const dashboardQuery = queryOptions({
	queryKey: ["admin", "dashboard"],
	queryFn: () => api<DashboardResponse>("/admin/dashboard"),
});
