import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { ItemKind } from "../../../../shared/api.ts";
import { orNotFound } from "../../../api.ts";
import { NotFoundState } from "../../../components/states.tsx";
import { Card, cx, PageTitle } from "../../../components/ui.tsx";
import { studentCourseQuery } from "../../../queries/student.ts";

const KIND_LABELS: Record<ItemKind, string> = { material: "Материал", test: "Тест" };

export const Route = createFileRoute("/student/courses/$courseId")({
	loader: ({ context, params }) =>
		orNotFound(context.queryClient.ensureQueryData(studentCourseQuery(params.courseId))),
	component: StudentCourse,
	notFoundComponent: () => (
		<NotFoundState title="Курс не найден" back={<Link to="/student">← Мои курсы</Link>} />
	),
});

function StudentCourse() {
	const { courseId } = Route.useParams();
	const { course } = useSuspenseQuery(studentCourseQuery(courseId)).data;
	return (
		<>
			<p className="mb-4">
				<Link to="/student">← Мои курсы</Link>
			</p>
			<PageTitle>{course.title}</PageTitle>
			<p className="mb-6 text-muted">{course.description}</p>
			<div className="grid gap-4">
				{course.modules.map((module, index) => (
					<Card key={module.id}>
						<h2 className="mb-2 text-lg font-semibold">
							Модуль {index + 1}. {module.title}
						</h2>
						{module.items.length === 0 ? (
							<p className="text-muted">В модуле пока нет материалов.</p>
						) : (
							<ol className="grid list-decimal gap-1 pl-5">
								{module.items.map((item) => (
									<li key={item.id}>
										<span
											className={cx(
												"mr-2 inline-block min-w-22 text-sm",
												item.kind === "test" ? "text-accent" : "text-muted",
											)}
										>
											{KIND_LABELS[item.kind]}
										</span>
										{item.title}
									</li>
								))}
							</ol>
						)}
					</Card>
				))}
			</div>
		</>
	);
}
