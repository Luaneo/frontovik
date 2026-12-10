import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminDashboard } from "../../components/admin-dashboard.tsx";
import { dashboardQuery } from "../../queries/analytics.ts";
import { ROLE_LABELS, ROLES } from "../../../shared/roles.ts";
import { Card, PageTitle, SectionTitle, Table } from "../../components/ui.tsx";
import { adminOverviewQuery } from "../../queries/admin.ts";

export const Route = createFileRoute("/admin/")({
	loader: ({ context }) =>
		Promise.all([
			context.queryClient.ensureQueryData(adminOverviewQuery),
			context.queryClient.ensureQueryData(dashboardQuery),
		]),
	component: AdminHome,
});

function AdminHome() {
	const { userCounts, groups, courses } = useSuspenseQuery(adminOverviewQuery).data;
	return (
		<>
			<PageTitle>Администрирование</PageTitle>
			<p className="mb-4">
				<Link to="/admin/manage">Пользователи и группы</Link>
			</p>
			<dl className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-4">
				{ROLES.map((role) => (
					<Card key={role}>
						<dt className="text-sm text-muted">{ROLE_LABELS[role]}</dt>
						<dd className="text-3xl font-semibold">{userCounts[role]}</dd>
					</Card>
				))}
			</dl>
			<SectionTitle>Группы</SectionTitle>
			<Table head={["Группа", "Студентов", "Преподаватели", "Курсы"]}>
				{groups.map((group) => (
					<tr key={group.id}>
						<td>{group.name}</td>
						<td>{group.studentCount}</td>
						<td>{group.teacherNames.join(", ") || "—"}</td>
						<td>{group.courseTitles.join(", ") || "—"}</td>
					</tr>
				))}
			</Table>
			<SectionTitle>Курсы</SectionTitle>
			<Table head={["Курс", "Ответственный", "Групп"]}>
				{courses.map((course) => (
					<tr key={course.id}>
						<td>{course.title}</td>
						<td>{course.ownerName}</td>
						<td>{course.groupCount}</td>
					</tr>
				))}
			</Table>
			<AdminDashboard />
		</>
	);
}
