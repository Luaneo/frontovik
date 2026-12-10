import { useId } from "react";
import { Button, cx } from "../components/ui.tsx";
import { OptionCard, OptionGrid } from "./parts.tsx";
import type {
	AnswerInputProps,
	EditorProps,
	QuestionUi,
	ReviewProps,
	SummaryProps,
} from "./registry.tsx";

const MAX_OPTIONS = 10;
const newOptionId = () => crypto.randomUUID().slice(0, 8);

function Editor({ data, onChange }: EditorProps<"single_choice">) {
	const name = useId();
	const { options, correctOptionId } = data;
	return (
		<fieldset className="grid gap-3">
			<legend className="mb-2 font-semibold">Варианты ответа — отметьте правильный</legend>
			{options.map((option, index) => (
				<div key={option.id} className="flex items-center gap-3">
					<input
						type="radio"
						name={name}
						className="size-5 shrink-0 cursor-pointer accent-accent"
						aria-label={`Вариант ${index + 1} — правильный`}
						checked={option.id === correctOptionId}
						onChange={() => onChange({ options, correctOptionId: option.id })}
						required
					/>
					<input
						className="w-full min-w-0 rounded-control border-3 border-ink bg-paper px-4 py-2.5 font-medium inset-shadow-well"
						aria-label={`Вариант ${index + 1}`}
						value={option.text}
						onChange={(event) =>
							onChange({
								correctOptionId,
								options: options.map((o) =>
									o.id === option.id ? { ...o, text: event.target.value } : o,
								),
							})
						}
						required
						maxLength={500}
					/>
					<Button
						variant="secondary"
						size="sm"
						aria-label={`Удалить вариант ${index + 1}`}
						disabled={options.length <= 2}
						onClick={() =>
							onChange({
								options: options.filter((o) => o.id !== option.id),
								correctOptionId: correctOptionId === option.id ? "" : correctOptionId,
							})
						}
					>
						✕
					</Button>
				</div>
			))}
			<Button
				variant="secondary"
				size="sm"
				className="justify-self-start"
				disabled={options.length >= MAX_OPTIONS}
				onClick={() =>
					onChange({ correctOptionId, options: [...options, { id: newOptionId(), text: "" }] })
				}
			>
				Добавить вариант
			</Button>
		</fieldset>
	);
}

function Summary({ data }: SummaryProps<"single_choice">) {
	return (
		<ul className="grid gap-1">
			{data.options.map((option) => {
				const correct = option.id === data.correctOptionId;
				return (
					<li key={option.id} className={cx(correct ? "font-semibold text-success" : "text-muted")}>
						{correct ? "✓ " : "· "}
						{option.text}
						{correct && <span className="sr-only"> (правильный ответ)</span>}
					</li>
				);
			})}
		</ul>
	);
}

function AnswerInput({ view, answer, onChange, labelledBy }: AnswerInputProps<"single_choice">) {
	const name = useId();
	return (
		<OptionGrid role="radiogroup" aria-labelledby={labelledBy}>
			{view.options.map((option) => (
				<OptionCard
					key={option.id}
					name={name}
					value={option.id}
					checked={answer === option.id}
					onChange={() => onChange(option.id)}
				>
					{option.text}
				</OptionCard>
			))}
		</OptionGrid>
	);
}

function Review({ view, answer }: ReviewProps<"single_choice">) {
	const chosen = view.options.find((option) => option.id === answer);
	return chosen ? (
		<p>
			<span className="text-muted">Ваш ответ: </span>
			{chosen.text}
		</p>
	) : (
		<p className="text-muted">Ответа нет</p>
	);
}

export const singleChoiceUi: QuestionUi<"single_choice"> = {
	empty: () => ({
		options: [
			{ id: newOptionId(), text: "" },
			{ id: newOptionId(), text: "" },
		],
		correctOptionId: "",
	}),
	Editor,
	Summary,
	AnswerInput,
	Review,
};
