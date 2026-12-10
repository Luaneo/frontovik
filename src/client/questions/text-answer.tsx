import { AddButton, ItemInput } from "./editing.tsx";
import type {
	AnswerInputProps,
	EditorProps,
	QuestionUi,
	ReviewProps,
	SummaryProps,
} from "./registry.tsx";

const MAX_ACCEPTED = 20;

/**
 * The accepted answers are plain strings; the editor keys its rows by position, which is fine
 * because rows are only appended or removed through these buttons.
 */
function Editor({ data, onChange }: EditorProps<"text_answer">) {
	const answers = data.acceptedAnswers;
	return (
		<fieldset className="grid gap-3">
			<legend className="mb-2 font-semibold">Правильные ответы</legend>
			<p className="text-sm text-muted">
				Регистр, лишние пробелы и разница между «е» и «ё» не учитываются. Знаки препинания и единицы
				измерения учитываются, поэтому перечислите все допустимые формы.
			</p>
			{answers.map((answer, index) => (
				<ItemInput
					key={index}
					label={`Правильный ответ ${index + 1}`}
					value={answer}
					maxLength={200}
					onChange={(text) =>
						onChange({ acceptedAnswers: answers.map((a, i) => (i === index ? text : a)) })
					}
					canRemove={answers.length > 1}
					onRemove={() => onChange({ acceptedAnswers: answers.filter((_, i) => i !== index) })}
				/>
			))}
			<AddButton
				disabled={answers.length >= MAX_ACCEPTED}
				onClick={() => onChange({ acceptedAnswers: [...answers, ""] })}
			>
				Добавить форму ответа
			</AddButton>
		</fieldset>
	);
}

function Summary({ data }: SummaryProps<"text_answer">) {
	return (
		<p>
			<span className="text-muted">Принимаются: </span>
			<span className="font-semibold text-success">
				{data.acceptedAnswers.map((answer) => `«${answer}»`).join(", ")}
			</span>
		</p>
	);
}

function AnswerInput({ answer, onChange, labelledBy }: AnswerInputProps<"text_answer">) {
	return (
		<label className="grid gap-2 font-semibold">
			<span>Ваш ответ</span>
			<input
				className="w-full max-w-md rounded-control border-3 border-ink bg-paper px-4 py-3 font-display text-2xl font-bold text-ink inset-shadow-well"
				aria-describedby={labelledBy}
				value={answer ?? ""}
				onChange={(event) => onChange(event.target.value)}
				maxLength={500}
				autoComplete="off"
				spellCheck={false}
			/>
		</label>
	);
}

function Review({ answer, solution }: ReviewProps<"text_answer">) {
	return (
		<>
			{answer?.trim() ? (
				<p>
					<span className="text-muted">Ваш ответ: </span>«{answer.trim()}»
				</p>
			) : (
				<p className="text-muted">Ответа нет</p>
			)}
			{solution && (
				<p>
					<span className="text-muted">
						{solution.acceptedAnswers.length > 1 ? "Правильные ответы: " : "Правильный ответ: "}
					</span>
					{solution.acceptedAnswers.map((a) => `«${a}»`).join(", ")}
				</p>
			)}
		</>
	);
}

export const textAnswerUi: QuestionUi<"text_answer"> = {
	empty: () => ({ acceptedAnswers: [""] }),
	Editor,
	Summary,
	AnswerInput,
	Review,
};
