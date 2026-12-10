import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
	QUESTION_TYPE_LABELS,
	QUESTION_TYPES,
	type QuestionContent,
	type QuestionType,
} from "../../../../../shared/questions.ts";
import type { BankQuestion, QuestionInput } from "../../../../../shared/tests.ts";
import { api, orNotFound } from "../../../../api.ts";
import { Markdown } from "../../../../components/Markdown.tsx";
import { NotFoundState } from "../../../../components/states.tsx";
import {
	Button,
	Card,
	ConfirmButton,
	ErrorText,
	PageTitle,
	SectionTitle,
	Tag,
	TextArea,
} from "../../../../components/ui.tsx";
import {
	emptyQuestion,
	QuestionDataEditor,
	QuestionSummary,
} from "../../../../questions/registry.tsx";
import { questionBankQuery } from "../../../../queries/tests.ts";

export const Route = createFileRoute("/teacher/courses/$courseId_/questions")({
	loader: ({ context, params }) =>
		orNotFound(context.queryClient.ensureQueryData(questionBankQuery(params.courseId))),
	component: QuestionBank,
	notFoundComponent: () => (
		<NotFoundState title="Курс не найден" back={<Link to="/teacher">← Мои курсы</Link>} />
	),
});

const enc = encodeURIComponent;

function QuestionBank() {
	const { courseId } = Route.useParams();
	const { course, questions } = useSuspenseQuery(questionBankQuery(courseId)).data;
	const queryClient = useQueryClient();
	// Remounting the form after a save clears it for the next question.
	const [formKey, setFormKey] = useState(0);
	const create = useMutation({
		mutationFn: (input: QuestionInput) =>
			api(`/teacher/courses/${enc(courseId)}/questions`, { body: input }),
		onSuccess: async () => {
			setFormKey(formKey + 1);
			await queryClient.invalidateQueries({ queryKey: ["teacher"] });
		},
	});

	return (
		<>
			<p className="mb-5">
				<Link to="/teacher/courses/$courseId" params={{ courseId }}>
					← К курсу «{course.title}»
				</Link>
			</p>
			<PageTitle>Банк вопросов</PageTitle>
			<p className="mb-8 max-w-2xl text-lg text-muted">
				Вопросы курса «{course.title}». Один вопрос можно добавить в несколько тестов. Правки не
				меняют уже начатые попытки: студент проходит ту версию, с которой начал.
			</p>
			<div className="grid max-w-3xl grid-cols-1 gap-7 pr-2 pb-2">
				<Card>
					<h2 className="mb-4 font-display text-base font-bold">Новый вопрос</h2>
					<QuestionForm
						key={formKey}
						submitLabel="Добавить вопрос"
						pending={create.isPending}
						error={create.error?.message}
						onSubmit={(input) => create.mutate(input)}
					/>
				</Card>
			</div>
			<SectionTitle>Вопросы ({questions.length})</SectionTitle>
			<div className="grid max-w-3xl grid-cols-1 gap-7 pr-2 pb-2">
				{questions.length === 0 && <p className="text-muted">В банке пока нет вопросов.</p>}
				{questions.map((question, index) => (
					<BankQuestionCard
						key={question.id}
						courseId={courseId}
						question={question}
						index={index}
					/>
				))}
			</div>
		</>
	);
}

function BankQuestionCard({
	courseId,
	question,
	index,
}: {
	courseId: string;
	question: BankQuestion;
	index: number;
}) {
	const [editing, setEditing] = useState(false);
	const queryClient = useQueryClient();
	const path = `/teacher/questions/${enc(question.id)}`;
	const save = useMutation({
		mutationFn: (input: QuestionInput) => api(path, { method: "PUT", body: input }),
		onSuccess: async () => {
			setEditing(false);
			await queryClient.invalidateQueries({ queryKey: ["teacher"] });
		},
	});
	const remove = useMutation({
		mutationFn: () => api(path, { method: "DELETE" }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["teacher"] }),
	});

	return (
		<Card>
			<section aria-label={`Вопрос ${index + 1}`} className="grid gap-4">
				<div className="flex flex-wrap items-center gap-3">
					<span className="font-display text-sm font-bold text-muted">№ {index + 1}</span>
					<Tag tone="accent">{QUESTION_TYPE_LABELS[question.type]}</Tag>
				</div>
				{editing ? (
					<QuestionForm
						initial={question}
						submitLabel="Сохранить"
						pending={save.isPending}
						error={save.error?.message}
						onSubmit={(input) => save.mutate(input)}
						onCancel={() => setEditing(false)}
					/>
				) : (
					<>
						<div className="font-semibold">
							<Markdown>{question.prompt}</Markdown>
						</div>
						<QuestionSummary question={question} />
						{question.explanation && (
							<p className="text-sm text-muted">Пояснение: {question.explanation}</p>
						)}
						<p className="text-sm">
							{question.usedIn.length === 0 ? (
								<span className="text-muted">Пока не используется в тестах.</span>
							) : (
								<>
									<span className="text-muted">В тестах: </span>
									{question.usedIn.map((use, n) => (
										<span key={use.itemId}>
											{n > 0 && ", "}
											<Link
												to="/teacher/courses/$courseId/tests/$itemId"
												params={{ courseId, itemId: use.itemId }}
											>
												{use.title}
											</Link>
										</span>
									))}
								</>
							)}
						</p>
						{remove.isError && <ErrorText>{remove.error.message}</ErrorText>}
						<div className="flex flex-wrap gap-2">
							<Button
								variant="secondary"
								size="sm"
								aria-label={`Изменить вопрос ${index + 1}`}
								onClick={() => setEditing(true)}
							>
								Изменить
							</Button>
							{question.usedIn.length === 0 && (
								<ConfirmButton
									label={`Удалить вопрос ${index + 1}`}
									disabled={remove.isPending}
									onConfirm={() => remove.mutate()}
								>
									Удалить
								</ConfirmButton>
							)}
						</div>
					</>
				)}
			</section>
		</Card>
	);
}

/** The authoring form: the prompt and explanation, plus the type's own fields. */
function QuestionForm({
	initial,
	submitLabel,
	pending,
	error,
	onSubmit,
	onCancel,
}: {
	initial?: QuestionInput;
	submitLabel: string;
	pending: boolean;
	error: string | undefined;
	onSubmit: (input: QuestionInput) => void;
	onCancel?: () => void;
}) {
	const [prompt, setPrompt] = useState(initial?.prompt ?? "");
	const [explanation, setExplanation] = useState(initial?.explanation ?? "");
	const [content, setContent] = useState<QuestionContent>(() =>
		initial
			? ({ type: initial.type, data: initial.data } as QuestionContent)
			: emptyQuestion("single_choice"),
	);
	return (
		<form
			className="grid gap-5"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit({ ...content, prompt, explanation });
			}}
		>
			<label className="grid gap-1.5 font-semibold">
				<span>Тип вопроса</span>
				<select
					className="w-full rounded-control border-3 border-ink bg-paper px-4 py-3 font-medium"
					value={content.type}
					onChange={(event) => setContent(emptyQuestion(event.target.value as QuestionType))}
				>
					{QUESTION_TYPES.map((type) => (
						<option key={type} value={type}>
							{QUESTION_TYPE_LABELS[type]}
						</option>
					))}
				</select>
			</label>
			<TextArea
				label="Текст вопроса (Markdown)"
				rows={3}
				value={prompt}
				onChange={(event) => setPrompt(event.target.value)}
				required
				maxLength={2000}
			/>
			<QuestionDataEditor question={content} onChange={setContent} />
			<TextArea
				label="Пояснение (необязательно)"
				rows={2}
				value={explanation}
				onChange={(event) => setExplanation(event.target.value)}
				maxLength={2000}
			/>
			{error && <ErrorText>{error}</ErrorText>}
			<div className="flex flex-wrap gap-3">
				<Button type="submit" disabled={pending}>
					{submitLabel}
				</Button>
				{onCancel && (
					<Button variant="secondary" onClick={onCancel}>
						Отмена
					</Button>
				)}
			</div>
		</form>
	);
}
