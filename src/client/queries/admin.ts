import { queryOptions } from "@tanstack/react-query";
import type { AdminOverviewResponse } from "../../shared/api.ts";
import { api } from "../api.ts";

export const adminOverviewQuery = queryOptions({
	queryKey: ["admin", "overview"],
	queryFn: () => api<AdminOverviewResponse>("/admin/overview"),
});
