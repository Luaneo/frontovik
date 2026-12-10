import type { ReactNode } from "react";
import { Button } from "../components/ui.tsx";

/** Pieces shared by the teacher's question editors. */

export const MAX_ITEMS = 10;

/** A short random id for a new option, answer or pair. */
export const newItemId = () => crypto.randomUUID().slice(0, 8);

const INPUT_CLASS =
	"w-full min-w-0 rounded-control border-3 border-ink bg-paper px-4 py-2.5 font-medium inset-shadow-well";

/** One editable line: an optional control in front, the text, and a remove button. */
export function ItemInput({
	label,
	value,
	onChange,
	onRemove,
	canRemove = true,
	removeLabel = `Удалить: ${label}`,
	maxLength = 500,
	before,
}: {
	/** The text's accessible name. */
	label: string;
	value: string;
	onChange: (value: string) => void;
	/** Without it, the line has no remove button. */
	onRemove?: () => void;
	canRemove?: boolean;
	removeLabel?: string;
	maxLength?: number;
	before?: ReactNode;
}) {
	return (
		<div className="flex items-center gap-3">
			{before}
			<input
				className={INPUT_CLASS}
				aria-label={label}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				required
				maxLength={maxLength}
			/>
			{onRemove && (
				<Button
					variant="secondary"
					size="sm"
					aria-label={removeLabel}
					disabled={!canRemove}
					onClick={onRemove}
				>
					✕
				</Button>
			)}
		</div>
	);
}

export function AddButton({
	children,
	disabled,
	onClick,
}: {
	children: ReactNode;
	disabled?: boolean;
	onClick: () => void;
}) {
	return (
		<Button
			variant="secondary"
			size="sm"
			className="justify-self-start"
			disabled={disabled}
			onClick={onClick}
		>
			{children}
		</Button>
	);
}
