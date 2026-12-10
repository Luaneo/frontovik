import { useMutation } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { createContext, type KeyboardEvent, type ReactNode, use, useState } from "react";
import {
	CODE_LANGUAGE_LABELS,
	CODE_LANGUAGES,
	CODE_LIMITS,
	type CodeLanguage,
	type CodeTest,
	type TeacherCheckRequest,
	type TrialRunResponse,
	type TrialRunResult,
	VERDICT_LABELS,
	type Verdict,
} from "../../shared/code.ts";
import type { AnswerMap } from "../../shared/questions.ts";
import { api } from "../api.ts";
import {
	Button,
	Checkbox,
	cx,
	ErrorText,
	SelectField,
	TextArea,
	TextField,
} from "../components/ui.tsx";
import { plural } from "../format.ts";
import { AddButton, newItemId } from "./editing.tsx";
import type {
	AnswerInputProps,
	EditorProps,
	QuestionUi,
	ReviewProps,
	SummaryProps,
} from "./registry.tsx";

/**
 * Runs a program on a question's examples during an attempt. The attempt page provides it; where
 * nothing does (the landing demo), the «Запустить на примерах» button isn't shown.
 */
export const CodeRunContext = createContext<
	((questionId: string, answer: AnswerMap["code"]) => Promise<TrialRunResult>) | null
>(null);

const formatSeconds = (ms: number) => `${(ms / 1000).toLocaleString("ru-RU")} с`;
const limitsText = (timeLimitMs: number, memoryLimitMb: number) =>
	`Время на тест: ${formatSeconds(timeLimitMs)}, память: ${memoryLimitMb} МБ`;

/** A monospace editor for code: Tab indents instead of leaving the field. */
function CodeArea({
	label,
	value,
	onChange,
	rows = 14,
	describedBy,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	rows?: number;
	describedBy?: string;
}) {
	const indent = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.key !== "Tab" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
			return;
		}
		event.preventDefault();
		const area = event.currentTarget;
		const { selectionStart: start, selectionEnd: end } = area;
		onChange(`${value.slice(0, start)}    ${value.slice(end)}`);
		requestAnimationFrame(() => area.setSelectionRange(start + 4, start + 4));
	};
	return (
		<TextArea
			label={label}
			mono
			rows={rows}
			value={value}
			onChange={(event) => onChange(event.target.value)}
			onKeyDown={indent}
			maxLength={CODE_LIMITS.maxSourceChars}
			spellCheck={false}
			autoCapitalize="off"
			autoComplete="off"
			aria-describedby={describedBy}
		/>
	);
}

function Pre({ children, className }: { children: ReactNode; className?: string }) {
	return (
		<pre
			className={cx(
				"overflow-x-auto rounded-control border-3 border-ink bg-paper px-3 py-2 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap",
				className,
			)}
		>
			{children === "" ? <span className="text-muted">(пусто)</span> : children}
		</pre>
	);
}

const verdictTone = (verdict: Verdict) => (verdict === "accepted" ? "text-success" : "text-danger");

/** Results of a trial run: each test's verdict, and what the program printed where it failed. */
function TrialResults({ result, title }: { result: TrialRunResult; title: string }) {
	const passed = result.tests.filter((t) => t.verdict === "accepted").length;
	return (
		<section aria-label={title} className="grid gap-3">
			<p className="font-semibold">
				{title}: пройдено {passed} из {result.tests.length}
			</p>
			{result.compileError !== null ? (
				<div>
					<p className="font-semibold text-danger">{VERDICT_LABELS.compile_error}</p>
					<Pre>{result.compileError}</Pre>
				</div>
			) : (
				<ol className="grid gap-3">
					{result.tests.map((test, index) => (
						<li key={test.testId} className="grid gap-1.5">
							<p>
								{test.sample ? "Пример" : "Тест"} {index + 1}:{" "}
								<span className={cx("font-semibold", verdictTone(test.verdict))}>
									{VERDICT_LABELS[test.verdict]}
								</span>
								{test.timeMs !== null && <span className="text-muted"> · {test.timeMs} мс</span>}
							</p>
							{test.verdict !== "accepted" && (
								<div className="grid gap-2 text-sm sm:grid-cols-2">
									<div>
										<p className="text-muted">Ожидалось</p>
										<Pre>{test.expected}</Pre>
									</div>
									<div>
										<p className="text-muted">Вывод программы</p>
										<Pre>{test.actual}</Pre>
									</div>
									{test.stderr && (
										<div className="sm:col-span-2">
											<p className="text-muted">Сообщения об ошибках</p>
											<Pre>{test.stderr}</Pre>
										</div>
									)}
								</div>
							)}
						</li>
					))}
				</ol>
			)}
		</section>
	);
}

// ---- teacher ----------------------------------------------------------------------------------

function TestEditor({
	test,
	index,
	onChange,
	onRemove,
	canRemove,
}: {
	test: CodeTest;
	index: number;
	onChange: (test: CodeTest) => void;
	onRemove: () => void;
	canRemove: boolean;
}) {
	const n = index + 1;
	return (
		<fieldset className="grid gap-3 rounded-control border-3 border-ink/20 p-3">
			<legend className="px-1 font-semibold">Тест {n}</legend>
			<div className="grid gap-3 sm:grid-cols-2">
				<TextArea
					label={`Ввод теста ${n}`}
					mono
					rows={3}
					value={test.input}
					maxLength={CODE_LIMITS.maxTestChars}
					onChange={(event) => onChange({ ...test, input: event.target.value })}
				/>
				<TextArea
					label={`Вывод теста ${n}`}
					mono
					rows={3}
					value={test.output}
					maxLength={CODE_LIMITS.maxTestChars}
					onChange={(event) => onChange({ ...test, output: event.target.value })}
				/>
			</div>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<Checkbox
					label={`Тест ${n} — пример, его видит студент`}
					checked={test.sample}
					onChange={(event) => onChange({ ...test, sample: event.target.checked })}
				/>
				<Button
					variant="secondary"
					size="sm"
					aria-label={`Удалить тест ${n}`}
					disabled={!canRemove}
					onClick={onRemove}
				>
					✕
				</Button>
			</div>
		</fieldset>
	);
}

/** Runs a reference solution on every test of the question being edited (saved or not). */
function ReferenceCheck({ data }: { data: EditorProps<"code">["data"] }) {
	const { courseId } = useParams({ strict: false });
	const [language, setLanguage] = useState<CodeLanguage>(data.languages[0] ?? "c");
	const [source, setSource] = useState("");
	const check = useMutation({
		mutationFn: () =>
			api<TrialRunResponse>(`/teacher/courses/${encodeURIComponent(courseId ?? "")}/code-check`, {
				body: {
					language,
					source,
					timeLimitMs: data.timeLimitMs,
					memoryLimitMb: data.memoryLimitMb,
					tests: data.tests,
				} satisfies TeacherCheckRequest,
			}),
	});
	return (
		<details className="rounded-control border-3 border-ink/20 p-3">
			<summary className="cursor-pointer font-semibold">Проверить тесты эталонным решением</summary>
			<div className="mt-3 grid gap-3">
				<p className="text-sm text-muted">
					Решение запускается на всех тестах, включая скрытые, и нигде не сохраняется.
				</p>
				<SelectField
					label="Язык решения"
					value={language}
					onChange={(event) => setLanguage(event.target.value as CodeLanguage)}
				>
					{CODE_LANGUAGES.map((id) => (
						<option key={id} value={id}>
							{CODE_LANGUAGE_LABELS[id]}
						</option>
					))}
				</SelectField>
				<CodeArea label="Эталонное решение" value={source} onChange={setSource} rows={10} />
				<Button
					variant="secondary"
					className="justify-self-start"
					disabled={check.isPending || source.trim() === "" || !courseId}
					onClick={() => check.mutate()}
				>
					{check.isPending ? "Проверяем…" : "Проверить на всех тестах"}
				</Button>
				{check.isError && <ErrorText>{check.error.message}</ErrorText>}
				{check.data && <TrialResults title="Эталонное решение" result={check.data.result} />}
			</div>
		</details>
	);
}

function Editor({ data, onChange }: EditorProps<"code">) {
	const set = (patch: Partial<typeof data>) => onChange({ ...data, ...patch });
	const number = (value: string, fallback: number) =>
		Number.isFinite(Number.parseInt(value, 10)) ? Number.parseInt(value, 10) : fallback;
	return (
		<div className="grid gap-5">
			<fieldset className="grid gap-2">
				<legend className="mb-1 font-semibold">Разрешённые языки</legend>
				<div className="grid gap-2 sm:grid-cols-2">
					{CODE_LANGUAGES.map((id) => (
						<Checkbox
							key={id}
							label={CODE_LANGUAGE_LABELS[id]}
							checked={data.languages.includes(id)}
							onChange={(event) =>
								set({
									languages: event.target.checked
										? CODE_LANGUAGES.filter((l) => l === id || data.languages.includes(l))
										: data.languages.filter((l) => l !== id),
								})
							}
						/>
					))}
				</div>
			</fieldset>
			<div className="grid gap-3 sm:grid-cols-2">
				<TextField
					label="Время на тест, мс"
					type="number"
					min={CODE_LIMITS.timeLimitMs.min}
					max={CODE_LIMITS.timeLimitMs.max}
					step={100}
					value={data.timeLimitMs}
					onChange={(event) => set({ timeLimitMs: number(event.target.value, data.timeLimitMs) })}
				/>
				<TextField
					label="Память, МБ"
					type="number"
					min={CODE_LIMITS.memoryLimitMb.min}
					max={CODE_LIMITS.memoryLimitMb.max}
					value={data.memoryLimitMb}
					onChange={(event) =>
						set({ memoryLimitMb: number(event.target.value, data.memoryLimitMb) })
					}
				/>
			</div>
			<p className="text-sm text-muted">
				Python, JavaScript, Java и Go получают больше времени: интерпретатору и виртуальной машине
				нужно время на запуск. На все тесты одной программы отводится минута: тесты, до которых
				очередь не дошла, считаются не пройденными по времени. Вывод сравнивается без учёта пробелов
				в конце строк и пустых строк в конце.
			</p>
			<fieldset className="grid gap-3">
				<legend className="mb-1 font-semibold">Тесты</legend>
				<p className="text-sm text-muted">
					Примеры студент видит в условии и может запускать на них программу. Остальные тесты
					скрыты: он узнает только, прошла ли программа каждый из них.
				</p>
				{data.tests.map((test, index) => (
					<TestEditor
						key={test.id}
						test={test}
						index={index}
						canRemove={data.tests.length > 1}
						onChange={(next) =>
							set({ tests: data.tests.map((t) => (t.id === test.id ? next : t)) })
						}
						onRemove={() => set({ tests: data.tests.filter((t) => t.id !== test.id) })}
					/>
				))}
				<AddButton
					disabled={data.tests.length >= CODE_LIMITS.maxTests}
					onClick={() =>
						set({
							tests: [...data.tests, { id: newItemId(), input: "", output: "", sample: false }],
						})
					}
				>
					Добавить тест
				</AddButton>
			</fieldset>
			<ReferenceCheck data={data} />
		</div>
	);
}

function Summary({ data }: SummaryProps<"code">) {
	const samples = data.tests.filter((t) => t.sample).length;
	return (
		<p>
			<span className="text-muted">Языки: </span>
			{data.languages.map((id) => CODE_LANGUAGE_LABELS[id]).join(", ")}
			<span className="text-muted">
				{" "}
				· {limitsText(data.timeLimitMs, data.memoryLimitMb)} · {data.tests.length}{" "}
				{plural(data.tests.length, ["тест", "теста", "тестов"])}, из них примеров: {samples}
			</span>
		</p>
	);
}

// ---- student ----------------------------------------------------------------------------------

function AnswerInput({ view, answer, onChange, labelledBy, questionId }: AnswerInputProps<"code">) {
	const run = use(CodeRunContext);
	const language = answer?.language ?? view.languages[0] ?? "c";
	const source = answer?.source ?? "";
	const trial = useMutation({
		mutationFn: () => run!(questionId, { language, source }),
	});
	return (
		<div className="grid gap-4">
			<p className="text-sm text-muted">
				{limitsText(view.timeLimitMs, view.memoryLimitMb)}. Программа читает данные из стандартного
				ввода и печатает ответ в стандартный вывод.
				{view.hiddenTests > 0 &&
					` Кроме примеров, её проверят на ${view.hiddenTests} ${plural(view.hiddenTests, ["скрытом тесте", "скрытых тестах", "скрытых тестах"])}.`}
			</p>
			{view.samples.length > 0 && (
				<div className="grid gap-3">
					{view.samples.map((sample, index) => (
						<div key={sample.id} className="grid gap-2 text-sm sm:grid-cols-2">
							<div>
								<p className="font-semibold">Пример {index + 1}: ввод</p>
								<Pre>{sample.input}</Pre>
							</div>
							<div>
								<p className="font-semibold">Пример {index + 1}: вывод</p>
								<Pre>{sample.output}</Pre>
							</div>
						</div>
					))}
				</div>
			)}
			{view.languages.length > 1 ? (
				<SelectField
					label="Язык"
					className="max-w-xs"
					value={language}
					onChange={(event) => onChange({ language: event.target.value as CodeLanguage, source })}
				>
					{view.languages.map((id) => (
						<option key={id} value={id}>
							{CODE_LANGUAGE_LABELS[id]}
						</option>
					))}
				</SelectField>
			) : (
				<p className="font-semibold">Язык: {CODE_LANGUAGE_LABELS[language]}</p>
			)}
			<CodeArea
				label="Код программы"
				value={source}
				onChange={(text) => onChange({ language, source: text })}
				describedBy={labelledBy}
			/>
			{run && view.samples.length > 0 && (
				<div className="grid gap-3">
					<Button
						variant="secondary"
						className="justify-self-start"
						disabled={trial.isPending || source.trim() === ""}
						onClick={() => trial.mutate()}
					>
						{trial.isPending ? "Запускаем…" : "Запустить на примерах"}
					</Button>
					<p className="text-sm text-muted">
						Запуск на примерах не тратит попытку и не даёт баллов.
					</p>
					{trial.isError && <ErrorText>{trial.error.message}</ErrorText>}
					{trial.data && <TrialResults title="Запуск на примерах" result={trial.data} />}
				</div>
			)}
		</div>
	);
}

function Review({ view, answer }: ReviewProps<"code">) {
	if (!answer || answer.source.trim() === "") return <p className="text-muted">Ответа нет</p>;
	const samples = new Set(view.samples.map((s) => s.id));
	const judgement = answer.judgement;
	return (
		<div className="grid gap-2">
			<details>
				<summary className="cursor-pointer">
					<span className="text-muted">Программа на языке </span>
					{CODE_LANGUAGE_LABELS[answer.language]}
				</summary>
				<Pre className="mt-2">{answer.source}</Pre>
			</details>
			{!judgement ? (
				<p className="text-muted">Программа не проверялась.</p>
			) : judgement.compileError !== null ? (
				<div>
					<p className="font-semibold text-danger">{VERDICT_LABELS.compile_error}</p>
					<Pre>{judgement.compileError}</Pre>
				</div>
			) : (
				<ol className="grid gap-0.5" aria-label="Результаты тестов">
					{judgement.tests.map((test, index) => (
						<li key={test.testId}>
							{samples.has(test.testId) ? "Пример" : "Скрытый тест"} {index + 1}:{" "}
							<span className={cx("font-semibold", verdictTone(test.verdict))}>
								{VERDICT_LABELS[test.verdict]}
							</span>
							{test.timeMs !== null && <span className="text-muted"> · {test.timeMs} мс</span>}
						</li>
					))}
				</ol>
			)}
		</div>
	);
}

export const codeUi: QuestionUi<"code"> = {
	empty: () => ({
		languages: [...CODE_LANGUAGES],
		timeLimitMs: CODE_LIMITS.timeLimitMs.default,
		memoryLimitMb: CODE_LIMITS.memoryLimitMb.default,
		tests: [{ id: newItemId(), input: "", output: "", sample: true }],
	}),
	Editor,
	Summary,
	AnswerInput,
	Review,
};
