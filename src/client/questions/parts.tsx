import type { ComponentProps, ReactNode } from "react";
import { cx } from "../components/ui.tsx";

/**
 * Pieces of the test-taking screen from the landing design (docs/design/variant-4.html: `.opt`,
 * `.steps`), in our colors. Shared by the answer inputs of every question type and the landing demo.
 */

/**
 * An answer option: a sticker card with a native radio (or checkbox) on top of it, invisible but
 * clickable and focusable. Checked, it turns ink and presses down.
 */
export function OptionCard({
	children,
	type = "radio",
	...input
}: Omit<ComponentProps<"input">, "type" | "className" | "children"> & {
	type?: "radio" | "checkbox";
	children: ReactNode;
}) {
	return (
		<label className="relative block">
			<input
				type={type}
				className="peer absolute inset-0 z-1 m-0 size-full cursor-pointer opacity-0"
				{...input}
			/>
			<span
				className={cx(
					"flex min-h-16 items-center gap-3 rounded-control border-3 border-ink bg-paper px-3.5 py-3 font-display text-[1.0625rem] leading-[1.2] font-bold shadow-lift transition-[translate,box-shadow,background-color,color] duration-75 ease-out",
					"peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-ink",
					"peer-[:hover:not(:checked)]:-translate-px peer-[:hover:not(:checked)]:shadow-lift-hover",
					"peer-checked:translate-1 peer-checked:bg-ink peer-checked:text-on-ink peer-checked:shadow-none",
					// The radio/checkbox mark drawn before the text.
					"before:grid before:size-5.5 before:shrink-0 before:place-items-center before:border-3 before:border-ink before:bg-surface before:text-sm before:leading-none before:font-extrabold",
					"peer-checked:before:border-on-ink peer-checked:before:bg-on-ink",
					type === "radio"
						? "before:rounded-full peer-checked:before:inset-ring-3 peer-checked:before:inset-ring-ink"
						: "before:rounded-md peer-checked:before:text-ink peer-checked:before:content-['✓']",
				)}
			>
				<span className="min-w-0 break-words hyphens-auto">{children}</span>
			</span>
		</label>
	);
}

/**
 * A native select in the sticker style; once something is chosen it turns ink and presses down,
 * like a checked option card.
 */
export function StickerSelect({ className, ...props }: ComponentProps<"select">) {
	const chosen = props.value !== undefined && props.value !== "";
	return (
		<div
			className={cx(
				"relative transition-[translate] duration-75 ease-out",
				chosen && "translate-1",
				className,
			)}
		>
			<select
				className={cx(
					"min-h-12 w-full cursor-pointer appearance-none truncate rounded-control border-3 border-ink py-2.5 pr-10 pl-3 font-medium transition-[box-shadow,background-color,color] duration-75 [&_option]:bg-paper [&_option]:text-ink",
					chosen ? "bg-ink text-on-ink" : "bg-paper text-ink shadow-lift hover:shadow-lift-hover",
				)}
				{...props}
			/>
			<span
				aria-hidden
				className={cx(
					"pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-lg leading-none font-bold",
					chosen ? "text-on-ink" : "text-ink",
				)}
			>
				▾
			</span>
		</div>
	);
}

/** Option cards in two columns (one on phones), with room for their shadows. */
export function OptionGrid({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cx("grid grid-cols-1 gap-3.5 pr-1 pb-1 sm:grid-cols-2", className)}
			{...props}
		/>
	);
}

/**
 * Round numbered steps, one per question: amber once answered, ink for the current one.
 * Clicking a step jumps to that question.
 */
export function StepDots({
	count,
	current,
	answered,
	onSelect,
}: {
	count: number;
	current: number;
	answered: (index: number) => boolean;
	onSelect: (index: number) => void;
}) {
	return (
		<ol className="flex flex-wrap items-center gap-y-2" aria-label="Вопросы теста">
			{Array.from({ length: count }, (_, index) => {
				const done = answered(index);
				const here = index === current;
				return (
					<li key={index} className="flex items-center">
						{index > 0 && <span aria-hidden className="h-0.75 w-3 bg-ink sm:w-4" />}
						<button
							type="button"
							aria-current={here ? "step" : undefined}
							aria-label={`Вопрос ${index + 1}${done ? ", есть ответ" : ""}`}
							onClick={() => onSelect(index)}
							className={cx(
								"size-9.5 cursor-pointer rounded-full border-3 border-ink font-display text-[0.8125rem] leading-none font-bold transition-colors",
								here ? "bg-ink" : done ? "bg-amber" : "bg-paper",
								here ? (done ? "text-amber" : "text-on-ink") : "text-ink",
							)}
						>
							{index + 1}
						</button>
					</li>
				);
			})}
		</ol>
	);
}
