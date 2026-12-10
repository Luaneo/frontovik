import { useId } from "react";
import type { ChoiceOption, QuestionDataMap } from "../../shared/questions.ts";
import { AddButton, ItemInput, MAX_ITEMS, newItemId } from "./editing.tsx";
import { StickerSelect } from "./parts.tsx";
import type {
	AnswerInputProps,
	EditorProps,
	QuestionUi,
	ReviewProps,
	SummaryProps,
} from "./registry.tsx";

type MatchingData = QuestionDataMap["matching"];

/**
 * The teacher edits pairs (left → its right) plus optional extra right items (distractors). The
 * stored shape is the content format: `left`, `right` and `correctPairs`, one pair per left item.
 */
interface Pair {
	left: ChoiceOption;
	right: ChoiceOption;
}

function toPairs(data: MatchingData): { pairs: Pair[]; extras: ChoiceOption[] } {
	const pairs = data.left.map((left) => {
		const rightId = data.correctPairs.find((pair) => pair.leftId === left.id)?.rightId;
		return {
			left,
			right: data.right.find((r) => r.id === rightId) ?? { id: newItemId(), text: "" },
		};
	});
	const used = new Set(pairs.map((pair) => pair.right.id));
	return { pairs, extras: data.right.filter((r) => !used.has(r.id)) };
}

function fromPairs(pairs: Pair[], extras: ChoiceOption[]): MatchingData {
	return {
		left: pairs.map((pair) => pair.left),
		right: [...pairs.map((pair) => pair.right), ...extras],
		correctPairs: pairs.map((pair) => ({ leftId: pair.left.id, rightId: pair.right.id })),
	};
}

const blankPair = (): Pair => ({
	left: { id: newItemId(), text: "" },
	right: { id: newItemId(), text: "" },
});

function Editor({ data, onChange }: EditorProps<"matching">) {
	const { pairs, extras } = toPairs(data);
	const set = (nextPairs: Pair[], nextExtras = extras) =>
		onChange(fromPairs(nextPairs, nextExtras));
	const total = pairs.length + extras.length;
	return (
		<div className="grid gap-5">
			<fieldset className="grid gap-3">
				<legend className="mb-2 font-semibold">Пары — слева элемент, справа его пара</legend>
				{pairs.map((pair, index) => (
					<div
						key={pair.left.id}
						className="grid gap-2 border-ink/10 pb-3 not-last:border-b-2 sm:grid-cols-2 sm:gap-3"
					>
						<ItemInput
							label={`Слева ${index + 1}`}
							value={pair.left.text}
							onChange={(text) =>
								set(pairs.map((p, i) => (i === index ? { ...p, left: { ...p.left, text } } : p)))
							}
						/>
						<ItemInput
							label={`Справа ${index + 1}`}
							value={pair.right.text}
							onChange={(text) =>
								set(pairs.map((p, i) => (i === index ? { ...p, right: { ...p.right, text } } : p)))
							}
							removeLabel={`Удалить пару ${index + 1}`}
							canRemove={pairs.length > 2}
							onRemove={() => set(pairs.filter((_, i) => i !== index))}
						/>
					</div>
				))}
				<AddButton disabled={total >= MAX_ITEMS} onClick={() => set([...pairs, blankPair()])}>
					Добавить пару
				</AddButton>
			</fieldset>
			<fieldset className="grid gap-3">
				<legend className="mb-2 font-semibold">Лишние варианты справа (необязательно)</legend>
				<p className="text-sm text-muted">
					Они попадут в выпадающие списки, но ни к чему не подходят. Правый список перемешивается
					для каждой попытки.
				</p>
				{extras.map((extra, index) => (
					<ItemInput
						key={extra.id}
						label={`Лишний вариант ${index + 1}`}
						value={extra.text}
						onChange={(text) =>
							set(
								pairs,
								extras.map((e) => (e.id === extra.id ? { ...e, text } : e)),
							)
						}
						onRemove={() =>
							set(
								pairs,
								extras.filter((e) => e.id !== extra.id),
							)
						}
					/>
				))}
				<AddButton
					disabled={total >= MAX_ITEMS}
					onClick={() => set(pairs, [...extras, { id: newItemId(), text: "" }])}
				>
					Добавить лишний вариант
				</AddButton>
			</fieldset>
		</div>
	);
}

function Summary({ data }: SummaryProps<"matching">) {
	const { pairs, extras } = toPairs(data);
	return (
		<div className="grid gap-1">
			<ul className="grid gap-1">
				{pairs.map((pair) => (
					<li key={pair.left.id}>
						{pair.left.text} → <span className="font-semibold text-success">{pair.right.text}</span>
					</li>
				))}
			</ul>
			{extras.length > 0 && (
				<p className="text-muted">Лишние: {extras.map((extra) => extra.text).join(", ")}</p>
			)}
		</div>
	);
}

function AnswerInput({ view, answer, onChange, labelledBy }: AnswerInputProps<"matching">) {
	const chosen = answer ?? {};
	const id = useId();
	return (
		<div className="grid gap-4 pr-1 pb-1" role="group" aria-labelledby={labelledBy}>
			{view.left.map((left) => (
				<div key={left.id} className="grid gap-1.5">
					<span
						id={`${id}-${left.id}`}
						className="font-display text-[0.9375rem] leading-[1.3] font-semibold"
					>
						{left.text}
					</span>
					<StickerSelect
						aria-labelledby={`${id}-${left.id}`}
						value={chosen[left.id] ?? ""}
						onChange={(event) => {
							const next = { ...chosen };
							if (event.target.value) next[left.id] = event.target.value;
							else delete next[left.id];
							onChange(next);
						}}
					>
						<option value="">Выберите пару</option>
						{view.right.map((right) => (
							<option key={right.id} value={right.id}>
								{right.text}
							</option>
						))}
					</StickerSelect>
				</div>
			))}
		</div>
	);
}

function Review({ view, answer, solution }: ReviewProps<"matching">) {
	const rightText = (id: string | undefined) => view.right.find((r) => r.id === id)?.text;
	return (
		<ul className="grid gap-0.5">
			{view.left.map((left) => {
				const chosen = answer?.[left.id];
				const correct = solution?.correctPairs.find((pair) => pair.leftId === left.id)?.rightId;
				return (
					<li key={left.id}>
						{left.text} → {rightText(chosen) ?? <span className="text-muted">нет ответа</span>}
						{correct && correct !== chosen && (
							<span className="text-muted"> (правильно: {rightText(correct)})</span>
						)}
					</li>
				);
			})}
		</ul>
	);
}

export const matchingUi: QuestionUi<"matching"> = {
	empty: () => fromPairs([blankPair(), blankPair()], []),
	Editor,
	Summary,
	AnswerInput,
	Review,
};
