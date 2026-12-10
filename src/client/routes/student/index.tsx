import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Gamification } from "../../components/gamification.tsx";
import { gamificationQuery } from "../../queries/analytics.ts";
import { PageTitle } from "../../components/ui.tsx";
import { studentCoursesQuery } from "../../queries/student.ts";

export const Route = createFileRoute("/student/")({
	loader: ({ context }) =>
		Promise.all([
			context.queryClient.ensureQueryData(studentCoursesQuery),
			context.queryClient.ensureQueryData(gamificationQuery),
		]),
	component: StudentHome,
});

function StudentHome() {
	const { courses } = useSuspenseQuery(studentCoursesQuery).data;
	return (
		<>
			<PageTitle>Мои курсы</PageTitle>
			{courses.length === 0 ? (
				<p className="text-muted">Вам пока не назначено ни одного курса.</p>
			) : (
				<ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
					{courses.map((course) => (
						<li key={course.id}>
							<Link
								to="/student/courses/$courseId"
								params={{ courseId: course.id }}
								className="block h-full rounded-card border border-line bg-surface px-5 py-4 text-fg hover:border-accent hover:no-underline"
							>
								<h2 className="text-lg font-semibold">{course.title}</h2>
								<p className="text-muted">{course.description}</p>
							</Link>
						</li>
					))}
				</ul>
			)}
			<Gamification />
		</>
	);
}
