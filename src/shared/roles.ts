export const ROLES = ["student", "teacher", "admin"] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
	student: "Студент",
	teacher: "Преподаватель",
	admin: "Администратор",
};

/** Where each role lands after signing in. */
export const ROLE_HOME = {
	student: "/student",
	teacher: "/teacher",
	admin: "/admin",
} as const satisfies Record<Role, string>;
