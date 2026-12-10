import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
	ACHIEVEMENTS,
	type AchievementId,
	GAME_RULES,
	levelOf,
	testRewards,
} from "../../shared/gamification.ts";
import {
	type Answer,
	type Answers,
	gradeAttempt,
	type QuestionContent,
	type QuestionType,
	toView,
} from "../../shared/questions.ts";
import { type AttemptResult, DEFAULT_PASS_PERCENT } from "../../shared/tests.ts";
import { AchievementBadge, AchievementList, LevelBar } from "./gamification.tsx";
import { AnswersReview, QuizCard, type QuizQuestion, Score } from "./quiz.tsx";
import { formatScore } from "./tests.tsx";
import { Button, buttonClass, Card, CardHeader } from "./ui.tsx";

/**
 * The landing's demo test: one question of each type, graded in the browser by the same
 * gradeAttempt() the server uses, with points, level and achievements by the course's rules.
 * Nothing is sent to the server.
 */
type DemoQuestion = QuestionContent & {
	id: string;
	prompt: string;
	points: number;
	explanation: string;
};

const DEMO_QUESTIONS: DemoQuestion[] = [
	{
		id: "demo-byte",
		type: "single_choice",
		prompt: "Сколько бит в одном байте?",
		points: 1,
		explanation: "Байт состоит из восьми бит.",
		data: {
			options: [
				{ id: "b4", text: "4" },
				{ id: "b8", text: "8" },
				{ id: "b16", text: "16" },
				{ id: "b1024", text: "1024" },
			],
			correctOptionId: "b8",
		},
	},
	{
		id: "demo-logic",
		type: "multiple_choice",
		prompt: "Какие выражения истинны?",
		points: 1,
		explanation:
			"«ИЛИ» истинно, если истинен хоть один операнд, а «НЕ 0» равно 1. Для «И» нужны обе единицы.",
		data: {
			options: [
				{ id: "and", text: "1 И 0" },
				{ id: "or", text: "1 ИЛИ 0" },
				{ id: "not", text: "НЕ 0" },
				{ id: "or0", text: "0 ИЛИ 0" },
			],
			correctOptionIds: ["or", "not"],
		},
	},
	{
		id: "demo-binary",
		type: "text_answer",
		prompt: "Запишите двоичное число `1011` в десятичной системе. Только цифры.",
		points: 1,
		explanation: "1011₂ = 8 + 0 + 2 + 1 = 11.",
		data: { acceptedAnswers: ["11"] },
	},
	{
		id: "demo-devices",
		type: "matching",
		prompt: "Соотнесите устройство и то, что оно делает.",
		points: 1,
		explanation:
			"Процессор выполняет команды, оперативная память держит данные программ до выключения, а накопитель хранит их и без питания.",
		data: {
			left: [
				{ id: "cpu", text: "Процессор" },
				{ id: "ram", text: "Оперативная память" },
				{ id: "drive", text: "Накопитель" },
			],
			right: [
				{ id: "disk", text: "хранит данные без питания" },
				{ id: "cmd", text: "выполняет команды" },
				{ id: "mem", text: "хранит данные до выключения" },
			],
			correctPairs: [
				{ leftId: "cpu", rightId: "cmd" },
				{ leftId: "ram", rightId: "mem" },
				{ leftId: "drive", rightId: "disk" },
			],
		},
	},
];

/** What the student sees: the view without the answer key, as in a course attempt. */
const QUIZ_QUESTIONS: QuizQuestion[] = DEMO_QUESTIONS.map((q) => ({
	id: q.id,
	prompt: q.prompt,
	points: q.points,
	...toView(q),
}));

const STORAGE_KEY = "lms:landing-demo";

interface DemoState {
	answers: Answers;
	submitted: boolean;
}

const EMPTY: DemoState = { answers: {}, submitted: false };

const isString = (value: unknown) => typeof value === "string";

/** Answer shapes per type: storage is user-editable, so restored answers are checked. */
const ANSWER_SHAPE: Record<QuestionType, (value: unknown) => boolean> = {
	single_choice: isString,
	multiple_choice: (value) => Array.isArray(value) && value.every(isString),
	text_answer: isString,
	matching: (value) =>
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		Object.values(value).every(isString),
};

function loadState(): DemoState {
	try {
		const saved = JSON.parse(
			localStorage.getItem(STORAGE_KEY) ?? "null",
		) as Partial<DemoState> | null;
		if (!saved || typeof saved !== "object") return EMPTY;
		const answers: Answers = {};
		for (const question of DEMO_QUESTIONS) {
			const value: unknown = saved.answers?.[question.id];
			if (value !== undefined && ANSWER_SHAPE[question.type](value)) {
				answers[question.id] = value as Answer;
			}
		}
		return { answers, submitted: saved.submitted === true };
	} catch {
		return EMPTY;
	}
}

function saveState(state: DemoState) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
	} catch {
		// Without storage the demo still works; it just forgets on reload.
	}
}

/** The hero: intro, the demo test and the level/achievements panel next to it. */
export function DemoHero() {
	const [state, setState] = useState(loadState);
	// Bumped by «Пройти ещё раз» so the quiz starts again from the first question.
	const [round, setRound] = useState(0);
	const update = (next: DemoState) => {
		setState(next);
		saveState(next);
	};

	const grade = gradeAttempt(DEMO_QUESTIONS, state.answers, DEFAULT_PASS_PERCENT);
	// Like a first attempt in the course; «Пройти ещё раз» starts over rather than adding attempts.
	const rewards: { points: number; achievements: readonly AchievementId[] } = state.submitted
		? testRewards([{ attemptNumber: 1, ...grade }])
		: { points: 0, achievements: [] };
	const level = levelOf(rewards.points);

	return (
		<div className="grid gap-7 pt-5 pb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,33.75rem)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-16 lg:gap-y-10 lg:pt-10 lg:pb-20">
			<div className="lg:col-start-1 lg:row-start-1">
				<h1 className="font-display text-[clamp(1.875rem,8.4vw,3.5rem)] leading-[1.08] font-extrabold tracking-[-0.02em] text-balance lg:text-[clamp(2.25rem,3.6vw,3.5rem)]">
					Проверьте себя до первой пары
				</h1>
				<p className="mt-4 max-w-136 sm:text-[1.1875rem] sm:leading-normal">
					Это пробный тест из четырёх вопросов, по одному каждого типа из курса «Введение в
					программирование». Баллы, уровни и достижения устроены так же, как в курсе.
				</p>
			</div>

			<div id="demo" className="min-w-0 scroll-mt-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
				{state.submitted ? (
					<DemoResult
						result={{
							...grade,
							expired: false,
							questions: reviewed(grade.questions, state.answers),
						}}
						points={rewards.points}
						achievements={rewards.achievements}
						onAgain={() => {
							update(EMPTY);
							setRound(round + 1);
						}}
					/>
				) : (
					<QuizCard
						key={round}
						label="Пробный тест"
						questions={QUIZ_QUESTIONS}
						answers={state.answers}
						onAnswer={(id, answer) =>
							update({ ...state, answers: { ...state.answers, [id]: answer } })
						}
						onSubmit={() => update({ ...state, submitted: true })}
					/>
				)}
				<p className="mt-4 text-[0.9375rem] text-muted">
					Ответы сохраняются в браузере: обновите страницу, они останутся. На сервер ничего не
					отправляется.
				</p>
			</div>

			<section
				aria-label="Прогресс в пробном тесте"
				className="grid gap-7 lg:sticky lg:top-6 lg:col-start-1 lg:row-start-2"
			>
				<LevelBar
					{...level}
					avatar={
						<span
							role="img"
							aria-label="Талисман курса, программист в каске"
							className="size-18 shrink-0 rounded-full border-3 border-ink bg-black bg-[url(/favicon.jpg)] bg-size-[215%_auto] bg-position-[42%_3%] bg-no-repeat shadow-lift"
						/>
					}
				/>
				<AchievementList
					achievements={ACHIEVEMENTS.map((achievement) => {
						const inDemo = achievement.id === "first_test" || achievement.id === "flawless";
						const earned = rewards.achievements.includes(achievement.id);
						return {
							...achievement,
							earned,
							status: earned ? "Получено" : inDemo ? "Ещё не получено" : "Откроется в курсе",
						};
					})}
				/>
			</section>
		</div>
	);
}

/** The graded questions with the answers and, since the demo has no secrets, the solutions. */
function reviewed(
	graded: ReturnType<typeof gradeAttempt>["questions"],
	answers: Answers,
): AttemptResult["questions"] {
	return graded.map((q) => {
		const question = DEMO_QUESTIONS.find((d) => d.id === q.questionId)!;
		return {
			...q,
			answer: answers[q.questionId] ?? null,
			solution: {
				type: question.type,
				data: question.data,
				explanation: question.explanation,
			} as AttemptResult["questions"][number]["solution"],
		};
	});
}

function DemoResult({
	result,
	points,
	achievements,
	onAgain,
}: {
	result: AttemptResult;
	points: number;
	achievements: readonly AchievementId[];
	onAgain: () => void;
}) {
	const heading = useRef<HTMLHeadingElement>(null);
	// The result replaces the form in place: move focus so screen readers announce it.
	useEffect(() => heading.current?.focus({ preventScroll: true }), []);
	const won = ACHIEVEMENTS.filter((a) => achievements.includes(a.id));
	return (
		<Card>
			<section aria-labelledby="demo-result-heading">
				<CardHeader>
					<h2
						id="demo-result-heading"
						ref={heading}
						tabIndex={-1}
						className="font-display text-base font-bold"
					>
						Проверено
					</h2>
				</CardHeader>
				<div className="flex flex-wrap items-start gap-x-10 gap-y-4">
					<Score label="Оценка за тест" value={formatScore(result)} />
					<p>
						<span className="mb-1 block text-[0.9375rem] text-muted">Игровые баллы</span>
						<strong className="inline-block -rotate-3 rounded-tag border-3 border-ink bg-amber px-3 pt-1 pb-1.25 font-display text-[1.75rem] leading-[1.1] font-extrabold shadow-lift">
							+{points}
						</strong>
					</p>
				</div>
				<p className="mt-4">
					{result.passed ? "Тест пройден" : "Тест не пройден"}: для зачёта нужно{" "}
					{DEFAULT_PASS_PERCENT}% от максимума. За пройденный тест начисляется{" "}
					{GAME_RULES.testPassed} игровых баллов, с первой попытки ещё {GAME_RULES.firstAttempt}. На
					оценку они не влияют.
				</p>
				{won.length > 0 && (
					<ul className="mt-4 grid gap-2.5" aria-label="Новые достижения">
						{won.map((achievement) => (
							<li key={achievement.id} className="flex items-center gap-3 font-semibold">
								<AchievementBadge id={achievement.id} earned small />
								Достижение «{achievement.title}»
							</li>
						))}
					</ul>
				)}
				<h3 className="mt-6 font-display text-base font-bold">Разбор ответов</h3>
				<AnswersReview questions={QUIZ_QUESTIONS} graded={result.questions} />
				<div className="mt-6 flex flex-wrap gap-3 pr-1 pb-1">
					<Button variant="secondary" onClick={onAgain}>
						Пройти ещё раз
					</Button>
					<Link to="/login" className={buttonClass()}>
						Войти
					</Link>
				</div>
				<p className="mt-4 text-[0.9375rem] text-muted">
					Регистрации нет. Учётную запись создаёт администратор курса.
				</p>
			</section>
		</Card>
	);
}
