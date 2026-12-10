import { type ReactNode, useId, useState } from "react";
import {
	type Answer,
	type Answers,
	isAnswered,
	QUESTION_TYPE_LABELS,
	type QuestionViewContent,
} from "../../shared/questions.ts";
import type { AttemptResult } from "../../shared/tests.ts";
import { plural } from "../format.ts";
import { StepDots } from "../questions/parts.tsx";
import { AnswerField, AnswerReview } from "../questions/registry.tsx";
import { Markdown } from "./Markdown.tsx";
import { formatScore } from "./tests.tsx";
import { Button, Card, CardHeader, cx } from "./ui.tsx";

/** A question as the student sees it: no answer key. */
export type QuizQuestion = QuestionViewContent & { id: string; prompt: string; points: number };

const points = (n: number) => `${n} ${plural(n, ["балл", "балла", "баллов"])}`;

/**
 * The test card: one question at a time, step dots to jump around, «Отправить на проверку» on
 * the last one. Used by course attempts and the landing demo; the caller owns the answers.
 */
export function QuizCard({
	label,
	questions,
	answers,
	onAnswer,
	onSubmit,
	submitting = false,
	error,
}: {
	label: string;
	questions: QuizQuestion[];
	answers: Answers;
	onAnswer: (questionId: string, answer: Answer) => void;
	onSubmit: () => void;
	submitting?: boolean;
	error?: ReactNode;
}) {
	const [index, setIndex] = useState(0);
	const promptId = useId();
	const question = questions[index]!;
	const last = index === questions.length - 1;
	const answered = (i: number) => isAnswered(questions[i]!.type, answers[questions[i]!.id]);
	const missing = questions.flatMap((_, i) => (answered(i) ? [] : [i + 1]));

	return (
		<Card>
			<form
				aria-label={label}
				noValidate
				onSubmit={(event) => {
					event.preventDefault();
					if (last) onSubmit();
					else setIndex(index + 1);
				}}
			>
				<CardHeader>
					<p className="font-display text-[0.9375rem] font-bold">
						Вопрос {index + 1} из {questions.length}
					</p>
					<p className="text-[0.9375rem] text-on-ink-muted">
						{QUESTION_TYPE_LABELS[question.type]}
					</p>
				</CardHeader>
				<div className="flex min-h-96 flex-col">
					<div className="mb-5">
						<StepDots
							count={questions.length}
							current={index}
							answered={answered}
							onSelect={setIndex}
						/>
					</div>
					<div className="mb-5" key={question.id}>
						<div
							id={promptId}
							className="font-display text-[1.1875rem] leading-[1.3] font-semibold"
						>
							<Markdown>{question.prompt}</Markdown>
						</div>
						<p className="mt-1 text-sm text-muted">{points(question.points)}</p>
					</div>
					<AnswerField
						key={`answer-${question.id}`}
						question={question}
						answer={answers[question.id]}
						onChange={(value) => onAnswer(question.id, value)}
						labelledBy={promptId}
					/>
					<div className="mt-auto grid gap-3 pt-6">
						{last && missing.length > 0 && (
							<p className="text-[0.9375rem] text-muted">
								Без ответа {missing.length === 1 ? "вопрос" : "вопросы"} {missing.join(", ")}. Их
								можно отправить пустыми, но баллов за них не будет.
							</p>
						)}
						{error}
						<div className="flex justify-between gap-3 pr-1 pb-1">
							<Button
								variant="secondary"
								disabled={index === 0}
								onClick={() => setIndex(index - 1)}
							>
								Назад
							</Button>
							<Button type="submit" disabled={submitting}>
								{last ? "Отправить на проверку" : "Дальше"}
							</Button>
						</div>
					</div>
				</div>
			</form>
		</Card>
	);
}

/** A big number with a label above it, for results. */
export function Score({ label, value }: { label: string; value: ReactNode }) {
	return (
		<p>
			<span className="block text-[0.9375rem] text-muted">{label}</span>
			<strong className="block font-display text-[2.5rem] leading-[1.15] font-extrabold tracking-[-0.02em]">
				{value}
			</strong>
		</p>
	);
}

/** The sticker under the score: «Тест пройден» or «Не пройден». */
export function PassSticker({ passed }: { passed: boolean }) {
	return (
		<p
			className={cx(
				"inline-block -rotate-3 rounded-tag border-3 border-ink px-3 py-1 font-display text-2xl font-extrabold shadow-lift",
				passed ? "bg-success-tint" : "bg-danger-tint",
			)}
		>
			{passed ? "Тест пройден" : "Не пройден"}
		</p>
	);
}

/**
 * Each question with the student's answer, a mark and the points; with `solution` (the detailed
 * review), also the correct answer and the explanation.
 */
export function AnswersReview({
	questions,
	graded,
}: {
	questions: QuizQuestion[];
	graded: AttemptResult["questions"];
}) {
	const byId = new Map(graded.map((q) => [q.questionId, q]));
	return (
		<ol className="mt-3 grid gap-2">
			{questions.map((question, index) => {
				const result = byId.get(question.id);
				const ok = result?.correct ?? false;
				return (
					<li
						key={question.id}
						className={cx(
							"grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-tag px-3.5 py-3 text-[0.9375rem] leading-[1.45]",
							ok ? "bg-success-tint" : "bg-danger-tint",
						)}
					>
						<span
							aria-hidden
							className={cx(
								"mt-0.5 grid size-6.5 place-items-center rounded-full border-2 border-ink text-sm font-bold text-white",
								ok ? "bg-success" : "bg-danger",
							)}
						>
							{ok ? "✓" : "✕"}
						</span>
						<div className="min-w-0">
							<p className="sr-only">{ok ? "Верно." : "Неверно."}</p>
							<div className="flex gap-1.5 font-semibold">
								<span className="leading-[1.65]">{index + 1}.</span>
								<div className="min-w-0">
									<Markdown>{question.prompt}</Markdown>
								</div>
							</div>
							<div className="mt-0.5">
								<AnswerReview
									question={question}
									answer={result?.answer ?? null}
									solution={result?.solution}
								/>
							</div>
							{result?.solution?.explanation && (
								<div className="mt-1">
									<span className="text-muted">Пояснение:</span>
									<Markdown>{result.solution.explanation}</Markdown>
								</div>
							)}
							<p className="text-muted">
								{formatScore({ score: result?.pointsEarned ?? 0, maxScore: question.points })}{" "}
								{plural(question.points, ["балла", "баллов", "баллов"])}
							</p>
						</div>
					</li>
				);
			})}
		</ol>
	);
}
