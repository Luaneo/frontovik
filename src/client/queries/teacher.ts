import { queryOptions } from "@tanstack/react-query";
import type { TeacherOverviewResponse } from "../../shared/api.ts";
import { api } from "../api.ts";

export const teacherOverviewQuery = queryOptions({
	queryKey: ["teacher", "overview"],
	queryFn: () => api<TeacherOverviewResponse>("/teacher/overview"),
});
