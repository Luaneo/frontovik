import { queryOptions } from "@tanstack/react-query";
import type { CurrentUser, MeResponse } from "../../shared/api.ts";
import { api, ApiError } from "../api.ts";

/** The signed-in user, or null. Kept forever; login/logout write it directly. */
export const meQuery = queryOptions({
	queryKey: ["auth", "me"],
	queryFn: async (): Promise<CurrentUser | null> => {
		try {
			return (await api<MeResponse>("/auth/me")).user;
		} catch (error) {
			if (error instanceof ApiError && error.status === 401) return null;
			throw error;
		}
	},
	staleTime: Infinity,
});
