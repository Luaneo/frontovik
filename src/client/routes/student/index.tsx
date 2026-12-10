import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Gamification } from "../../components/gamification.tsx";
import { cardLinkClass, PageTitle, Tag } from "../../components/ui.tsx";
import { gamificationQuery } from "../../queries/analytics.ts";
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
				<ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-6 pr-2 pb-2">
					{courses.map((course) => (
						<li key={course.id}>
							<Link
								to="/student/courses/$courseId"
								params={{ courseId: course.id }}
								className={`${cardLinkClass} h-full`}
							>
								<Tag tone="amber">Курс</Tag>
								<h2 className="mt-4 font-display text-xl font-bold tracking-[-0.01em]">
									{course.title}
								</h2>
								<p className="mt-2 text-muted">{course.description}</p>
							</Link>
						</li>
					))}
				</ul>
			)}
			<Gamification />
		</>
	);
}
