import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageTitle, SectionTitle, Table, Tag } from "../../components/ui.tsx";
import { teacherOverviewQuery } from "../../queries/teacher.ts";

export const Route = createFileRoute("/teacher/")({
	loader: ({ context }) => context.queryClient.ensureQueryData(teacherOverviewQuery),
	component: TeacherHome,
});

function TeacherHome() {
	const { groups, ownedCourses } = useSuspenseQuery(teacherOverviewQuery).data;
	return (
		<>
			<PageTitle>Мои группы</PageTitle>
			{groups.length === 0 ? (
				<p className="text-muted">Вы пока не назначены ни в одну группу.</p>
			) : (
				<Table head={["Группа", "Студентов", "Курсы"]}>
					{groups.map((group) => (
						<tr key={group.id}>
							<td>{group.name}</td>
							<td>{group.studentCount}</td>
							<td>
								{group.courses.length ? (
									<ul className="grid gap-2">
										{group.courses.map((course) => (
											<li key={course.id}>
												<Link
													to="/teacher/groups/$groupId/courses/$courseId"
													params={{ groupId: group.id, courseId: course.id }}
												>
													{course.title} — результаты
												</Link>
											</li>
										))}
									</ul>
								) : (
									"—"
								)}
							</td>
						</tr>
					))}
				</Table>
			)}
			<SectionTitle>Мои курсы</SectionTitle>
			{ownedCourses.length === 0 ? (
				<p className="text-muted">У вас пока нет своих курсов.</p>
			) : (
				<ul className="flex flex-wrap gap-3 pr-1">
					{ownedCourses.map((course) => (
						<li key={course.id} className="odd:-rotate-1 even:rotate-1">
							<Tag size="md">{course.title}</Tag>
						</li>
					))}
				</ul>
			)}
		</>
	);
}
