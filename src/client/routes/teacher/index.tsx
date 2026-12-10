import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { CreateCourseResponse } from "../../../shared/materials.ts";
import { api } from "../../api.ts";
import {
	Button,
	Card,
	cardLinkClass,
	ErrorText,
	PageTitle,
	SectionTitle,
	Table,
	Tag,
	TextArea,
	TextField,
} from "../../components/ui.tsx";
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
			<ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-6 pr-2 pb-2">
				{ownedCourses.map((course) => (
					<li key={course.id}>
						<Link
							to="/teacher/courses/$courseId"
							params={{ courseId: course.id }}
							className={`${cardLinkClass} h-full`}
						>
							<Tag tone="amber">Курс</Tag>
							<h3 className="mt-4 font-display text-lg font-bold hyphens-auto">{course.title}</h3>
							<p className="mt-2 text-muted">{course.description || "Без описания"}</p>
						</Link>
					</li>
				))}
				<li>
					<NewCourseForm />
				</li>
			</ul>
		</>
	);
}

function NewCourseForm() {
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const create = useMutation({
		mutationFn: () =>
			api<CreateCourseResponse>("/teacher/courses", { body: { title, description } }),
		onSuccess: async ({ course }) => {
			await queryClient.invalidateQueries({ queryKey: ["teacher"] });
			await navigate({ to: "/teacher/courses/$courseId", params: { courseId: course.id } });
		},
	});
	return (
		<Card className="h-full">
			<form
				className="grid gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					create.mutate();
				}}
			>
				<h3 className="font-display text-lg font-bold">Новый курс</h3>
				<TextField
					label="Название курса"
					value={title}
					onChange={(event) => setTitle(event.target.value)}
					required
					maxLength={200}
				/>
				<TextArea
					label="Описание"
					rows={2}
					value={description}
					onChange={(event) => setDescription(event.target.value)}
					maxLength={2000}
				/>
				{create.isError && <ErrorText>{create.error.message}</ErrorText>}
				<Button type="submit" disabled={create.isPending}>
					Создать курс
				</Button>
			</form>
		</Card>
	);
}
