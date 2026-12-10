import { queryOptions } from "@tanstack/react-query";
import type { ManagementResponse } from "../../shared/admin.ts";
import { api } from "../api.ts";
export const adminManagementQuery = queryOptions({
	queryKey: ["admin", "management"],
	queryFn: () => api<ManagementResponse>("/admin/management"),
});
