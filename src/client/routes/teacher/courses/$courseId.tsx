import {
	type UseMutationResult,
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { CourseOutline, OutlineItem, OutlineModule } from "../../../../shared/api.ts";
import type {
	AuthoringGroup,
	CreatedResponse,
	MoveDirection,
} from "../../../../shared/materials.ts";
import { api, orNotFound } from "../../../api.ts";
import { NotFoundState } from "../../../components/states.tsx";
import {
	Button,
	buttonClass,
	Card,
	CardHeader,
	Checkbox,
	ConfirmButton,
	ErrorText,
	PageTitle,
	Tag,
	TextArea,
	TextField,
} from "../../../components/ui.tsx";
import { courseAuthoringQuery } from "../../../queries/materials.ts";

export const Route = createFileRoute("/teacher/courses/$courseId")({
	loader: ({ context, params }) =>
		orNotFound(context.queryClient.ensureQueryData(courseAuthoringQuery(params.courseId))),
	component: CourseEditor,
	notFoundComponent: () => (
		<NotFoundState title="Курс не найден" back={<Link to="/teacher">← Мои курсы</Link>} />
	),
});

interface EditRequest {
	path: string;
	method?: string;
	body?: unknown;
}

/** One mutation for every small authoring action on the page; each refreshes teacher data. */
type Edit = UseMutationResult<unknown, Error, EditRequest>;

const enc = encodeURIComponent;

function CourseEditor() {
	const { courseId } = Route.useParams();
	const { course, groups } = useSuspenseQuery(courseAuthoringQuery(courseId)).data;
	const queryClient = useQueryClient();
	const edit: Edit = useMutation({
		mutationFn: ({ path, method = "POST", body }: EditRequest) => api(path, { method, body }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["teacher"] }),
	});

	return (
		<>
			<p className="mb-5">
				<Link to="/teacher">← Мои группы и курсы</Link>
			</p>
			<PageTitle>{course.title}</PageTitle>
			<div className="grid max-w-4xl grid-cols-1 gap-7 pr-2 pb-2">
				{edit.isError && <ErrorText>{edit.error.message}</ErrorText>}
				<div className="grid grid-cols-1 gap-7 md:grid-cols-[3fr_2fr]">
					<DetailsCard course={course} edit={edit} />
					<GroupsCard courseId={courseId} groups={groups} edit={edit} />
				</div>
			</div>
			<div className="mt-10 mb-4 flex flex-wrap items-center justify-between gap-3">
				<h2 className="font-display text-xl font-bold tracking-[-0.01em]">Модули</h2>
				<Link
					to="/teacher/courses/$courseId/questions"
					params={{ courseId }}
					className={buttonClass({ variant: "secondary", size: "sm" })}
				>
					Банк вопросов
				</Link>
			</div>
			<div className="grid max-w-4xl grid-cols-1 gap-7 pr-2 pb-2">
				{course.modules.length === 0 && (
					<p className="text-muted">В курсе пока нет модулей. Добавьте первый ниже.</p>
				)}
				{course.modules.map((module, index) => (
					<ModuleCard
						key={module.id}
						courseId={courseId}
						module={module}
						index={index}
						last={index === course.modules.length - 1}
						edit={edit}
					/>
				))}
				<NewModuleForm courseId={courseId} edit={edit} />
			</div>
		</>
	);
}

function DetailsCard({ course, edit }: { course: CourseOutline; edit: Edit }) {
	const [title, setTitle] = useState(course.title);
	const [description, setDescription] = useState(course.description);
	return (
		<Card>
			<form
				className="grid gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					edit.mutate({
						path: `/teacher/courses/${enc(course.id)}`,
						method: "PATCH",
						body: { title, description },
					});
				}}
			>
				<h2 className="font-display text-base font-bold">О курсе</h2>
				<TextField
					label="Название курса"
					value={title}
					onChange={(event) => setTitle(event.target.value)}
					required
					maxLength={200}
				/>
				<TextArea
					label="Описание"
					rows={3}
					value={description}
					onChange={(event) => setDescription(event.target.value)}
					maxLength={2000}
				/>
				<Button type="submit" size="sm" className="justify-self-start" disabled={edit.isPending}>
					Сохранить описание
				</Button>
			</form>
		</Card>
	);
}

function GroupsCard({
	courseId,
	groups,
	edit,
}: {
	courseId: string;
	groups: AuthoringGroup[];
	edit: Edit;
}) {
	const [selected, setSelected] = useState(
		() => new Set(groups.filter((group) => group.assigned).map((group) => group.id)),
	);
	const toggle = (groupId: string, on: boolean) => {
		const next = new Set(selected);
		if (on) next.add(groupId);
		else next.delete(groupId);
		setSelected(next);
	};
	return (
		<Card>
			<form
				className="grid gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					edit.mutate({
						path: `/teacher/courses/${enc(courseId)}/groups`,
						method: "PUT",
						body: { groupIds: [...selected] },
					});
				}}
			>
				<h2 className="font-display text-base font-bold">Группы</h2>
				{groups.length === 0 ? (
					<p className="text-muted">Вы пока не ведёте ни одной группы.</p>
				) : (
					<>
						<fieldset className="grid gap-2">
							<legend className="mb-2 text-sm text-muted">
								Курс видят студенты отмеченных групп.
							</legend>
							{groups.map((group) => (
								<Checkbox
									key={group.id}
									label={group.name}
									checked={selected.has(group.id)}
									onChange={(event) => toggle(group.id, event.target.checked)}
								/>
							))}
						</fieldset>
						<Button
							type="submit"
							size="sm"
							className="justify-self-start"
							disabled={edit.isPending}
						>
							Сохранить группы
						</Button>
					</>
				)}
			</form>
		</Card>
	);
}

function MoveButtons({
	what,
	path,
	first,
	last,
	edit,
}: {
	what: string;
	path: string;
	first: boolean;
	last: boolean;
	edit: Edit;
}) {
	const move = (direction: MoveDirection) => edit.mutate({ path, body: { direction } });
	return (
		<>
			<Button
				variant="secondary"
				size="sm"
				aria-label={`Поднять ${what}`}
				disabled={first || edit.isPending}
				onClick={() => move("up")}
			>
				↑
			</Button>
			<Button
				variant="secondary"
				size="sm"
				aria-label={`Опустить ${what}`}
				disabled={last || edit.isPending}
				onClick={() => move("down")}
			>
				↓
			</Button>
		</>
	);
}

function ModuleCard({
	courseId,
	module,
	index,
	last,
	edit,
}: {
	courseId: string;
	module: OutlineModule;
	index: number;
	last: boolean;
	edit: Edit;
}) {
	const [renaming, setRenaming] = useState(false);
	const [title, setTitle] = useState(module.title);
	const what = `модуль «${module.title}»`;
	const modulePath = `/teacher/modules/${enc(module.id)}`;
	return (
		<Card>
			<CardHeader>
				<h3 className="font-display text-base font-bold">
					Модуль {index + 1}. {module.title}
				</h3>
			</CardHeader>
			<div className="mb-4 flex flex-wrap gap-2">
				<MoveButtons
					what={what}
					path={`${modulePath}/move`}
					first={index === 0}
					last={last}
					edit={edit}
				/>
				<Button variant="secondary" size="sm" onClick={() => setRenaming(!renaming)}>
					Переименовать
				</Button>
				<ConfirmButton
					label={`Удалить ${what}`}
					disabled={edit.isPending}
					onConfirm={() => edit.mutate({ path: modulePath, method: "DELETE" })}
				>
					Удалить
				</ConfirmButton>
			</div>
			{renaming && (
				<form
					className="mb-5 flex flex-wrap items-end gap-3"
					onSubmit={(event) => {
						event.preventDefault();
						edit.mutate(
							{ path: modulePath, method: "PATCH", body: { title } },
							{ onSuccess: () => setRenaming(false) },
						);
					}}
				>
					<TextField
						label="Новое название модуля"
						className="min-w-0 grow basis-56"
						value={title}
						onChange={(event) => setTitle(event.target.value)}
						required
						maxLength={200}
					/>
					<Button type="submit" disabled={edit.isPending}>
						Сохранить
					</Button>
				</form>
			)}
			{module.items.length === 0 ? (
				<p className="text-muted">В модуле пока ничего нет.</p>
			) : (
				<ol className="grid">
					{module.items.map((item, itemIndex) => (
						<ItemRow
							key={item.id}
							courseId={courseId}
							item={item}
							index={itemIndex}
							last={itemIndex === module.items.length - 1}
							edit={edit}
						/>
					))}
				</ol>
			)}
			<NewItemForm courseId={courseId} moduleId={module.id} edit={edit} />
		</Card>
	);
}

function ItemRow({
	courseId,
	item,
	index,
	last,
	edit,
}: {
	courseId: string;
	item: OutlineItem;
	index: number;
	last: boolean;
	edit: Edit;
}) {
	const kind = item.kind === "material" ? "материал" : "тест";
	const what = `${kind} «${item.title}»`;
	const itemPath = `/teacher/items/${enc(item.id)}`;
	return (
		<li className="grid gap-2 border-ink/10 py-3 not-first:border-t-2 sm:flex sm:items-center sm:gap-3">
			<div className="flex min-w-0 flex-1 items-center gap-3">
				<span className="w-5 shrink-0 font-display text-sm font-bold text-muted">{index + 1}</span>
				<Tag tone={item.kind === "test" ? "amber" : "plain"} className="w-26 text-center">
					{item.kind === "material" ? "Материал" : "Тест"}
				</Tag>
				<span className="min-w-0">
					{item.kind === "material" ? (
						<Link
							to="/teacher/courses/$courseId/materials/$itemId"
							params={{ courseId, itemId: item.id }}
							className="block"
						>
							{item.title}
						</Link>
					) : (
						<Link
							to="/teacher/courses/$courseId/tests/$itemId"
							params={{ courseId, itemId: item.id }}
							className="block"
						>
							{item.title}
						</Link>
					)}
					<span className="block text-sm text-muted">
						{item.published ? "Опубликован" : "Черновик — студенты не видят"}
					</span>
				</span>
			</div>
			<div className="flex flex-wrap gap-2 pl-8 sm:pl-0">
				<MoveButtons
					what={what}
					path={`${itemPath}/move`}
					first={index === 0}
					last={last}
					edit={edit}
				/>
				<Button
					variant="secondary"
					size="sm"
					aria-label={`${item.published ? "Снять с публикации" : "Опубликовать"} ${what}`}
					disabled={edit.isPending}
					onClick={() =>
						edit.mutate({ path: itemPath, method: "PATCH", body: { published: !item.published } })
					}
				>
					{item.published ? "Скрыть" : "Опубликовать"}
				</Button>
				<ConfirmButton
					label={`Удалить ${what}`}
					disabled={edit.isPending}
					onConfirm={() => edit.mutate({ path: itemPath, method: "DELETE" })}
				>
					Удалить
				</ConfirmButton>
			</div>
		</li>
	);
}

function NewItemForm({
	courseId,
	moduleId,
	edit,
}: {
	courseId: string;
	moduleId: string;
	edit: Edit;
}) {
	const [title, setTitle] = useState("");
	const navigate = useNavigate();
	return (
		<form
			className="mt-4 flex flex-wrap items-end gap-3 border-t-2 border-ink/10 pt-4"
			onSubmit={(event) => {
				event.preventDefault();
				// Two submit buttons: the one pressed says what to create (Enter creates a material).
				const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
				const kind = submitter?.value === "tests" ? "tests" : "materials";
				edit.mutate(
					{ path: `/teacher/modules/${enc(moduleId)}/${kind}`, body: { title } },
					{
						// A new item is empty: go straight to filling it in.
						onSuccess: (created) => {
							const params = { courseId, itemId: (created as CreatedResponse).id };
							return kind === "tests"
								? navigate({ to: "/teacher/courses/$courseId/tests/$itemId", params })
								: navigate({ to: "/teacher/courses/$courseId/materials/$itemId", params });
						},
					},
				);
			}}
		>
			<TextField
				label="Новый материал или тест"
				placeholder="Название"
				className="min-w-0 grow basis-56"
				value={title}
				onChange={(event) => setTitle(event.target.value)}
				required
				maxLength={200}
			/>
			<div className="flex flex-wrap gap-3">
				<Button type="submit" variant="secondary" value="materials" disabled={edit.isPending}>
					Добавить материал
				</Button>
				<Button type="submit" variant="secondary" value="tests" disabled={edit.isPending}>
					Добавить тест
				</Button>
			</div>
		</form>
	);
}

function NewModuleForm({ courseId, edit }: { courseId: string; edit: Edit }) {
	const [title, setTitle] = useState("");
	return (
		<Card>
			<form
				className="flex flex-wrap items-end gap-3"
				onSubmit={(event) => {
					event.preventDefault();
					edit.mutate(
						{ path: `/teacher/courses/${enc(courseId)}/modules`, body: { title } },
						{ onSuccess: () => setTitle("") },
					);
				}}
			>
				<TextField
					label="Новый модуль"
					placeholder="Название"
					className="min-w-0 grow basis-56"
					value={title}
					onChange={(event) => setTitle(event.target.value)}
					required
					maxLength={200}
				/>
				<Button type="submit" disabled={edit.isPending}>
					Добавить модуль
				</Button>
			</form>
		</Card>
	);
}
