import { useId } from "react";
import type { ChoiceOption } from "../../shared/questions.ts";
import { cx } from "../components/ui.tsx";
import { AddButton, ItemInput, MAX_ITEMS, newItemId } from "./editing.tsx";
import { OptionCard, OptionGrid } from "./parts.tsx";
import type {
	AnswerInputProps,
	EditorProps,
	QuestionUi,
	ReviewProps,
	SummaryProps,
} from "./registry.tsx";

/** Single and multiple choice: the same options, one or several of them correct. */

const blankOptions = (): ChoiceOption[] => [
	{ id: newItemId(), text: "" },
	{ id: newItemId(), text: "" },
];

/** Options with a radio (single) or checkbox (multiple) in front of each to mark it correct. */
function ChoiceEditor({
	options,
	correct,
	multiple,
	onChange,
}: {
	options: ChoiceOption[];
	correct: string[];
	multiple: boolean;
	onChange: (options: ChoiceOption[], correct: string[]) => void;
}) {
	const name = useId();
	return (
		<fieldset className="grid gap-3">
			<legend className="mb-2 font-semibold">
				{multiple
					? "Варианты ответа — отметьте все правильные"
					: "Варианты ответа — отметьте правильный"}
			</legend>
			{options.map((option, index) => (
				<ItemInput
					key={option.id}
					label={`Вариант ${index + 1}`}
					value={option.text}
					onChange={(text) =>
						onChange(
							options.map((o) => (o.id === option.id ? { ...o, text } : o)),
							correct,
						)
					}
					canRemove={options.length > 2}
					onRemove={() =>
						onChange(
							options.filter((o) => o.id !== option.id),
							correct.filter((id) => id !== option.id),
						)
					}
					before={
						<input
							type={multiple ? "checkbox" : "radio"}
							name={name}
							className="size-5 shrink-0 cursor-pointer accent-accent"
							aria-label={`Вариант ${index + 1} — правильный`}
							checked={correct.includes(option.id)}
							onChange={(event) =>
								onChange(
									options,
									!multiple
										? [option.id]
										: event.target.checked
											? [...correct, option.id]
											: correct.filter((id) => id !== option.id),
								)
							}
						/>
					}
				/>
			))}
			<AddButton
				disabled={options.length >= MAX_ITEMS}
				onClick={() => onChange([...options, { id: newItemId(), text: "" }], correct)}
			>
				Добавить вариант
			</AddButton>
		</fieldset>
	);
}

function ChoiceSummary({ options, correct }: { options: ChoiceOption[]; correct: string[] }) {
	return (
		<ul className="grid gap-1">
			{options.map((option) => {
				const right = correct.includes(option.id);
				return (
					<li key={option.id} className={cx(right ? "font-semibold text-success" : "text-muted")}>
						{right ? "✓ " : "· "}
						{option.text}
						{right && <span className="sr-only"> (правильный ответ)</span>}
					</li>
				);
			})}
		</ul>
	);
}

function ChosenReview({
	options,
	chosen,
	correct,
}: {
	options: ChoiceOption[];
	chosen: string[];
	/** The correct option ids, shown with the detailed review. */
	correct?: string[];
}) {
	const texts = (ids: string[]) =>
		options
			.filter((option) => ids.includes(option.id))
			.map((o) => o.text)
			.join("; ");
	return (
		<>
			{chosen.length > 0 ? (
				<p>
					<span className="text-muted">Ваш ответ: </span>
					{texts(chosen)}
				</p>
			) : (
				<p className="text-muted">Ответа нет</p>
			)}
			{correct && (
				<p>
					<span className="text-muted">
						{correct.length > 1 ? "Правильные ответы: " : "Правильный ответ: "}
					</span>
					{texts(correct)}
				</p>
			)}
		</>
	);
}

// ---- single choice ----------------------------------------------------------------------------

function SingleEditor({ data, onChange }: EditorProps<"single_choice">) {
	return (
		<ChoiceEditor
			options={data.options}
			correct={data.correctOptionId ? [data.correctOptionId] : []}
			multiple={false}
			onChange={(options, correct) => onChange({ options, correctOptionId: correct[0] ?? "" })}
		/>
	);
}

function SingleAnswer({ view, answer, onChange, labelledBy }: AnswerInputProps<"single_choice">) {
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

export const singleChoiceUi: QuestionUi<"single_choice"> = {
	empty: () => ({ options: blankOptions(), correctOptionId: "" }),
	Editor: SingleEditor,
	Summary: ({ data }: SummaryProps<"single_choice">) => (
		<ChoiceSummary options={data.options} correct={[data.correctOptionId]} />
	),
	AnswerInput: SingleAnswer,
	Review: ({ view, answer, solution }: ReviewProps<"single_choice">) => (
		<ChosenReview
			options={view.options}
			chosen={answer ? [answer] : []}
			correct={solution && [solution.correctOptionId]}
		/>
	),
};

// ---- multiple choice --------------------------------------------------------------------------

function MultipleEditor({ data, onChange }: EditorProps<"multiple_choice">) {
	return (
		<ChoiceEditor
			options={data.options}
			correct={data.correctOptionIds}
			multiple
			onChange={(options, correctOptionIds) => onChange({ options, correctOptionIds })}
		/>
	);
}

function MultipleAnswer({
	view,
	answer,
	onChange,
	labelledBy,
}: AnswerInputProps<"multiple_choice">) {
	const chosen = answer ?? [];
	const hintId = useId();
	return (
		<div className="grid gap-3">
			<p id={hintId} className="text-muted">
				Отметьте все подходящие варианты.
			</p>
			<OptionGrid role="group" aria-labelledby={labelledBy} aria-describedby={hintId}>
				{view.options.map((option) => (
					<OptionCard
						key={option.id}
						type="checkbox"
						value={option.id}
						checked={chosen.includes(option.id)}
						onChange={(event) =>
							onChange(
								event.target.checked
									? [...chosen, option.id]
									: chosen.filter((id) => id !== option.id),
							)
						}
					>
						{option.text}
					</OptionCard>
				))}
			</OptionGrid>
		</div>
	);
}

export const multipleChoiceUi: QuestionUi<"multiple_choice"> = {
	empty: () => ({ options: blankOptions(), correctOptionIds: [] }),
	Editor: MultipleEditor,
	Summary: ({ data }: SummaryProps<"multiple_choice">) => (
		<ChoiceSummary options={data.options} correct={data.correctOptionIds} />
	),
	AnswerInput: MultipleAnswer,
	Review: ({ view, answer, solution }: ReviewProps<"multiple_choice">) => (
		<ChosenReview
			options={view.options}
			chosen={answer ?? []}
			correct={solution?.correctOptionIds}
		/>
	),
};
