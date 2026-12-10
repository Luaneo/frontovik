import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useRef } from "react";
import type { CompleteMaterialResponse } from "../../../../../../shared/materials.ts";
import { api, orNotFound } from "../../../../../api.ts";
import { Markdown } from "../../../../../components/Markdown.tsx";
import { NotFoundState } from "../../../../../components/states.tsx";
import { buttonClass, Card, ErrorText, PageTitle, Tag } from "../../../../../components/ui.tsx";
import { studentProgressQuery } from "../../../../../queries/analytics.ts";
import { studentMaterialQuery } from "../../../../../queries/materials.ts";
import { useReadToEnd } from "../../../../../useReadToEnd.ts";

export const Route = createFileRoute("/student/courses/$courseId_/materials/$itemId")({
	loader: async ({ context, params }) => {
		const [{ material }] = await orNotFound(
			Promise.all([
				context.queryClient.ensureQueryData(studentMaterialQuery(params.itemId)),
				context.queryClient.ensureQueryData(studentProgressQuery(params.courseId)),
			]),
		);
		if (material.courseId !== params.courseId) throw notFound();
	},
	component: StudentMaterial,
	notFoundComponent: () => (
		<NotFoundState title="Материал не найден" back={<Link to="/student">← Мои курсы</Link>} />
	),
});

function formatSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} Б`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
	return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

function StudentMaterial() {
	const { courseId, itemId } = Route.useParams();
	const { material, completed } = useSuspenseQuery(studentMaterialQuery(itemId)).data;
	const { course, progress } = useSuspenseQuery(studentProgressQuery(courseId)).data;
	const queryClient = useQueryClient();
	const complete = useMutation({
		mutationFn: () =>
			api<CompleteMaterialResponse>(`/student/materials/${encodeURIComponent(itemId)}/complete`, {
				method: "POST",
			}),
		// Progress, points and achievements all follow from the new event.
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["student"] }),
	});
	const article = useRef<HTMLElement>(null);
	useReadToEnd(article, !completed && complete.isIdle, complete.mutate);

	const outline = progress.modules.flatMap((module) => module.items);
	const next = outline
		.slice(outline.findIndex((item) => item.id === itemId) + 1)
		.find((item) => item.kind === "material");
	const studied = completed || complete.isSuccess;

	return (
		<>
			<p className="mb-5">
				<Link to="/student/courses/$courseId" params={{ courseId }}>
					← {course.title}
				</Link>
			</p>
			<PageTitle>{material.title}</PageTitle>
			<p className="mb-6" role="status">
				{studied ? (
					<Tag tone="ink" size="md">
						✓ Просмотрено
					</Tag>
				) : (
					<span className="text-muted">
						Дочитайте до конца — материал отметится как просмотренный.
					</span>
				)}
			</p>
			<div className="grid max-w-4xl grid-cols-1 gap-7 pr-2 pb-2">
				<Card>
					<article ref={article} aria-label={material.title}>
						{material.body.trim() ? (
							<Markdown>{material.body}</Markdown>
						) : (
							<p className="text-muted">Текст материала пока пуст.</p>
						)}
					</article>
				</Card>
				{material.attachments.length > 0 && (
					<Card>
						<h2 className="mb-3 font-display text-base font-bold">Файлы к материалу</h2>
						<ul className="grid gap-2">
							{material.attachments.map((file) => (
								<li key={file.id}>
									<a href={file.url} download={file.name}>
										{file.name}
									</a>{" "}
									<span className="text-sm text-muted">{formatSize(file.size)}</span>
								</li>
							))}
						</ul>
					</Card>
				)}
				{complete.isError && <ErrorText>{complete.error.message}</ErrorText>}
				<div className="flex flex-wrap gap-4">
					{next ? (
						<Link
							to="/student/courses/$courseId/materials/$itemId"
							params={{ courseId, itemId: next.id }}
							className={buttonClass()}
						>
							Дальше: {next.title} →
						</Link>
					) : null}
					<Link
						to="/student/courses/$courseId"
						params={{ courseId }}
						className={buttonClass({ variant: next ? "secondary" : "primary" })}
					>
						К плану курса
					</Link>
				</div>
			</div>
		</>
	);
}
