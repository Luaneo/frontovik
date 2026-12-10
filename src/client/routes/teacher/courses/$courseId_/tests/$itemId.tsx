import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { QUESTION_TYPE_LABELS } from "../../../../../../shared/questions.ts";
import {
	type BankQuestion,
	MAX_ATTEMPTS_LIMIT,
	MAX_QUESTION_POINTS,
	MAX_TIME_LIMIT_MINUTES,
	type SaveTestRequest,
	type TestDraft,
	type TestQuestionRef,
} from "../../../../../../shared/tests.ts";
import { api, orNotFound } from "../../../../../api.ts";
import { NotFoundState } from "../../../../../components/states.tsx";
import {
	Button,
	buttonClass,
	Card,
	Checkbox,
	ErrorText,
	PageTitle,
	Tag,
	TextField,
} from "../../../../../components/ui.tsx";
import { fromLocalInput, plural, toLocalInput } from "../../../../../format.ts";
import { questionBankQuery, testEditorQuery } from "../../../../../queries/tests.ts";

export const Route = createFileRoute("/teacher/courses/$courseId_/tests/$itemId")({
	loader: async ({ context, params }) => {
		const [{ test }] = await Promise.all([
			orNotFound(context.queryClient.ensureQueryData(testEditorQuery(params.itemId))),
			orNotFound(context.queryClient.ensureQueryData(questionBankQuery(params.courseId))),
		]);
		if (test.courseId !== params.courseId) throw notFound();
	},
	component: TestEditorPage,
	notFoundComponent: () => (
		<NotFoundState title="Тест не найден" back={<Link to="/teacher">← Мои курсы</Link>} />
	),
});

function TestEditorPage() {
	const { courseId, itemId } = Route.useParams();
	const { test } = useSuspenseQuery(testEditorQuery(itemId)).data;
	const { questions } = useSuspenseQuery(questionBankQuery(courseId)).data;
	// Keyed so that opening another test starts a fresh draft.
	return <TestEditor key={test.id} test={test} bank={questions} />;
}

/** One line of a prompt for lists: Markdown marks are left as typed. */
function PromptLine({ prompt }: { prompt: string }) {
	return <span className="line-clamp-3 font-medium break-words">{prompt}</span>;
}

function TestEditor({ test, bank }: { test: TestDraft; bank: BankQuestion[] }) {
	const [title, setTitle] = useState(test.title);
	const [passPercent, setPassPercent] = useState(test.passPercent);
	const [published, setPublished] = useState(test.published);
	const [picked, setPicked] = useState<TestQuestionRef[]>(test.questions);
	// Limits are typed as text: an empty field means "no limit".
	const [deadline, setDeadline] = useState(toLocalInput(test.deadline));
	const [timeLimit, setTimeLimit] = useState(test.timeLimitMinutes?.toString() ?? "");
	const [maxAttempts, setMaxAttempts] = useState(test.maxAttempts?.toString() ?? "");
	const [showReview, setShowReview] = useState(test.showReview);
	const [saved, setSaved] = useState(false);
	const queryClient = useQueryClient();

	const save = useMutation({
		mutationFn: (body: SaveTestRequest) =>
			api(`/teacher/tests/${encodeURIComponent(test.id)}`, { method: "PUT", body }),
		onSuccess: async () => {
			setSaved(true);
			await queryClient.invalidateQueries({ queryKey: ["teacher"] });
		},
	});

	const change = (next: TestQuestionRef[]) => {
		setPicked(next);
		setSaved(false);
	};
	const move = (index: number, by: -1 | 1) => {
		const next = [...picked];
		[next[index], next[index + by]] = [next[index + by]!, next[index]!];
		change(next);
	};
	const byId = new Map(bank.map((question) => [question.id, question]));
	const available = bank.filter((question) => !picked.some((p) => p.questionId === question.id));
	const maxScore = picked.reduce((sum, p) => sum + p.points, 0);

	return (
		<>
			<p className="mb-5">
				<Link to="/teacher/courses/$courseId" params={{ courseId: test.courseId }}>
					← К курсу
				</Link>
			</p>
			<PageTitle>{title || "Без названия"}</PageTitle>
			<form
				className="grid max-w-4xl grid-cols-1 gap-7 pr-2 pb-2"
				onSubmit={(event) => {
					event.preventDefault();
					save.mutate({
						title,
						passPercent,
						published,
						questions: picked,
						deadline: fromLocalInput(deadline),
						timeLimitMinutes: timeLimit === "" ? null : Number(timeLimit),
						maxAttempts: maxAttempts === "" ? null : Number(maxAttempts),
						showReview,
					});
				}}
			>
				<Card className="grid gap-5">
					<TextField
						label="Название теста"
						value={title}
						onChange={(event) => {
							setTitle(event.target.value);
							setSaved(false);
						}}
						required
						maxLength={200}
					/>
					<TextField
						label="Проходной балл, % от максимума"
						type="number"
						inputMode="numeric"
						className="max-w-56"
						min={1}
						max={100}
						value={passPercent}
						onChange={(event) => {
							setPassPercent(event.target.valueAsNumber || 0);
							setSaved(false);
						}}
						required
					/>
					<p className="text-sm text-muted">
						{picked.length} {plural(picked.length, ["вопрос", "вопроса", "вопросов"])}, максимум{" "}
						{maxScore} {plural(maxScore, ["балл", "балла", "баллов"])}. Засчитывается лучшая попытка
						студента.
					</p>
				</Card>

				<Card className="grid gap-4">
					<h2 className="font-display text-base font-bold">Вопросы теста</h2>
					{picked.length === 0 ? (
						<p className="text-muted">В тесте пока нет вопросов. Добавьте их из банка ниже.</p>
					) : (
						<ol className="grid">
							{picked.map((ref, index) => {
								const question = byId.get(ref.questionId);
								return (
									<li
										key={ref.questionId}
										className="grid gap-3 border-ink/10 py-3 not-first:border-t-2 sm:flex sm:items-center"
									>
										<div className="flex min-w-0 flex-1 items-start gap-3">
											<span className="w-5 shrink-0 font-display text-sm font-bold text-muted">
												{index + 1}
											</span>
											<PromptLine prompt={question?.prompt ?? "Вопрос удалён"} />
										</div>
										<div className="flex flex-wrap items-center gap-2 pl-8 sm:pl-0">
											<label className="flex items-center gap-2 text-sm font-semibold">
												<span className="sr-only">Баллы за вопрос {index + 1}</span>
												<input
													type="number"
													inputMode="numeric"
													min={1}
													max={MAX_QUESTION_POINTS}
													className="w-18 rounded-control border-3 border-ink bg-paper px-2 py-1.5 text-center font-medium inset-shadow-well"
													value={ref.points}
													onChange={(event) =>
														change(
															picked.map((p) =>
																p.questionId === ref.questionId
																	? { ...p, points: event.target.valueAsNumber || 0 }
																	: p,
															),
														)
													}
													required
												/>
												<span aria-hidden>{plural(ref.points, ["балл", "балла", "баллов"])}</span>
											</label>
											<Button
												variant="secondary"
												size="sm"
												aria-label={`Поднять вопрос ${index + 1}`}
												disabled={index === 0}
												onClick={() => move(index, -1)}
											>
												↑
											</Button>
											<Button
												variant="secondary"
												size="sm"
												aria-label={`Опустить вопрос ${index + 1}`}
												disabled={index === picked.length - 1}
												onClick={() => move(index, 1)}
											>
												↓
											</Button>
											<Button
												variant="secondary"
												size="sm"
												aria-label={`Убрать вопрос ${index + 1} из теста`}
												onClick={() =>
													change(picked.filter((p) => p.questionId !== ref.questionId))
												}
											>
												Убрать
											</Button>
										</div>
									</li>
								);
							})}
						</ol>
					)}
				</Card>

				<Card className="grid gap-4">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<h2 className="font-display text-base font-bold">Банк вопросов курса</h2>
						<Link
							to="/teacher/courses/$courseId/questions"
							params={{ courseId: test.courseId }}
							className={buttonClass({ variant: "secondary", size: "sm" })}
						>
							Открыть банк вопросов
						</Link>
					</div>
					{bank.length === 0 ? (
						<p className="text-muted">
							В банке пока нет вопросов. Создайте их в банке вопросов, затем вернитесь сюда.
						</p>
					) : available.length === 0 ? (
						<p className="text-muted">Все вопросы банка уже в тесте.</p>
					) : (
						<ul className="grid">
							{available.map((question) => (
								<li
									key={question.id}
									className="flex flex-wrap items-center gap-3 border-ink/10 py-3 not-first:border-t-2"
								>
									<Tag tone="accent">{QUESTION_TYPE_LABELS[question.type]}</Tag>
									<span className="min-w-0 flex-1 basis-48">
										<PromptLine prompt={question.prompt} />
									</span>
									<Button
										variant="secondary"
										size="sm"
										aria-label={`Добавить в тест: ${question.prompt}`}
										onClick={() => change([...picked, { questionId: question.id, points: 1 }])}
									>
										Добавить
									</Button>
								</li>
							))}
						</ul>
					)}
				</Card>

				<Card className="grid gap-5">
					<h2 className="font-display text-base font-bold">Сроки и попытки</h2>
					<p className="text-sm text-muted">Пустое поле — без ограничения.</p>
					<div className="grid gap-5 sm:grid-cols-3">
						<TextField
							label="Сдать до"
							type="datetime-local"
							value={deadline}
							onChange={(event) => {
								setDeadline(event.target.value);
								setSaved(false);
							}}
						/>
						<TextField
							label="Время на попытку, мин"
							type="number"
							inputMode="numeric"
							min={1}
							max={MAX_TIME_LIMIT_MINUTES}
							value={timeLimit}
							onChange={(event) => {
								setTimeLimit(event.target.value);
								setSaved(false);
							}}
						/>
						<TextField
							label="Попыток"
							type="number"
							inputMode="numeric"
							min={1}
							max={MAX_ATTEMPTS_LIMIT}
							value={maxAttempts}
							onChange={(event) => {
								setMaxAttempts(event.target.value);
								setSaved(false);
							}}
						/>
					</div>
					<Checkbox
						label="Показывать студентам подробный разбор: правильные ответы и пояснения"
						checked={showReview}
						onChange={(event) => {
							setShowReview(event.target.checked);
							setSaved(false);
						}}
					/>
				</Card>

				<Card className="grid gap-4">
					<Checkbox
						label="Опубликован — студенты видят тест"
						checked={published}
						onChange={(event) => {
							setPublished(event.target.checked);
							setSaved(false);
						}}
					/>
					{save.isError && <ErrorText>{save.error.message}</ErrorText>}
					<div className="flex flex-wrap items-center gap-4">
						<Button type="submit" disabled={save.isPending}>
							Сохранить
						</Button>
						<span role="status" className="font-semibold text-success">
							{saved && !save.isPending ? "✓ Сохранено" : ""}
						</span>
					</div>
				</Card>
			</form>
		</>
	);
}
