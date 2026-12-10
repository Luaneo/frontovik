import { type ComponentProps, type ReactNode, useState } from "react";

/**
 * Shared building blocks in the "sticker" style of landing variant 4: ink outlines, hard offset
 * shadows, things that press down when clicked. Screens use Tailwind utilities directly; reach for
 * these for the pieces every screen repeats, so the cabinets look the same.
 */

/** Joins class names, skipping falsy ones. */
export function cx(...classes: Array<string | false | null | undefined>): string {
	return classes.filter(Boolean).join(" ");
}

export function PageTitle({ children }: { children: ReactNode }) {
	return (
		<h1 className="mb-5 font-display text-title leading-[1.1] font-extrabold tracking-[-0.02em] text-balance hyphens-auto">
			{children}
		</h1>
	);
}

export function SectionTitle({ children }: { children: ReactNode }) {
	return (
		<h2 className="mt-10 mb-4 font-display text-xl font-bold tracking-[-0.01em]">{children}</h2>
	);
}

/** A cream card with an ink outline. Put a <CardHeader> first for the dark title bar. */
export function Card({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cx(
				"rounded-card border-3 border-ink bg-surface p-5 shadow-lift-lg sm:p-6",
				className,
			)}
			{...props}
		/>
	);
}

/** The dark bar at the top of a card: a title on the left, a short note on the right. */
export function CardHeader({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cx(
				"-mx-3 -mt-3 mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-tag bg-ink px-4 py-2.5 text-on-ink sm:-mx-4 sm:-mt-4",
				className,
			)}
			{...props}
		/>
	);
}

/** A card that is a link: lifts on hover, presses on click. */
export const cardLinkClass =
	"block rounded-card border-3 border-ink bg-surface p-5 font-normal text-ink shadow-lift-lg transition-[translate,box-shadow] duration-75 ease-out hover:-translate-0.5 hover:no-underline hover:shadow-lift-lg-hover active:translate-1.5 active:shadow-none sm:p-6";

type ButtonVariant = "primary" | "secondary" | "danger";
type ButtonSize = "md" | "sm";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
	primary: "bg-accent text-on-accent",
	secondary: "bg-paper text-ink",
	danger: "bg-danger-tint text-ink",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
	md: "min-h-12 px-5 py-2.5 not-disabled:active:translate-1",
	sm: "min-h-10 px-4 py-1.5 text-note not-disabled:active:translate-[3px]",
};

const BUTTON_OUTLINES: Record<ButtonSize, string> = {
	md: "border-ink shadow-lift not-disabled:hover:shadow-lift-hover",
	sm: "border-ink shadow-lift-sm not-disabled:hover:shadow-lift",
};

/**
 * Button look, for <button> and for links that should look like one. `onInk` swaps the ink
 * outline and shadow for light ones, for buttons on an ink background.
 */
export function buttonClass({
	variant = "primary",
	size = "md",
	onInk = false,
}: { variant?: ButtonVariant; size?: ButtonSize; onInk?: boolean } = {}): string {
	return cx(
		"inline-flex cursor-pointer items-center justify-center rounded-control border-3 text-center leading-tight font-semibold no-underline transition-[translate,box-shadow] duration-75 ease-out hover:no-underline not-disabled:hover:-translate-px not-disabled:active:shadow-none disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none",
		BUTTON_VARIANTS[variant],
		BUTTON_SIZES[size],
		onInk
			? "border-on-ink shadow-lift-on-ink not-disabled:hover:shadow-lift-on-ink-hover"
			: BUTTON_OUTLINES[size],
	);
}

export function Button({
	variant,
	size,
	className,
	type = "button",
	...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
	return (
		<button type={type} className={cx(buttonClass({ variant, size }), className)} {...props} />
	);
}

export function TextField({
	label,
	className,
	...props
}: ComponentProps<"input"> & { label: string }) {
	return (
		<label className={cx("grid gap-1.5 font-semibold", className)}>
			<span>{label}</span>
			<input className={FIELD_CLASS} {...props} />
		</label>
	);
}

const FIELD_CLASS =
	"w-full rounded-control border-3 border-ink bg-paper px-4 py-3 font-medium text-ink inset-shadow-well";

/** A labelled drop-down, styled like the text fields. */
export function SelectField({
	label,
	className,
	...props
}: ComponentProps<"select"> & { label: string }) {
	return (
		<label className={cx("grid gap-1.5 font-semibold", className)}>
			<span>{label}</span>
			<select className={cx(FIELD_CLASS, "cursor-pointer")} {...props} />
		</label>
	);
}

/** A labelled multi-line input. `mono` for code-like text such as Markdown. */
export function TextArea({
	label,
	mono = false,
	className,
	...props
}: ComponentProps<"textarea"> & { label: string; mono?: boolean }) {
	return (
		<label className={cx("grid gap-1.5 font-semibold", className)}>
			<span>{label}</span>
			<textarea
				className={cx(FIELD_CLASS, mono && "font-mono text-sm leading-relaxed")}
				{...props}
			/>
		</label>
	);
}

export function Checkbox({
	label,
	className,
	...props
}: Omit<ComponentProps<"input">, "type"> & { label: ReactNode }) {
	return (
		<label className={cx("flex cursor-pointer items-center gap-3 font-semibold", className)}>
			<input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-accent" {...props} />
			<span>{label}</span>
		</label>
	);
}

/**
 * A small "delete" button that asks again inline before acting (no browser dialogs).
 * `label` is the accessible name of the first button, e.g. «Удалить модуль «Основы»».
 */
export function ConfirmButton({
	children,
	label,
	onConfirm,
	disabled,
}: {
	children: ReactNode;
	label: string;
	onConfirm: () => void;
	disabled?: boolean;
}) {
	const [asking, setAsking] = useState(false);
	if (!asking) {
		return (
			<Button
				variant="secondary"
				size="sm"
				aria-label={label}
				disabled={disabled}
				onClick={() => setAsking(true)}
			>
				{children}
			</Button>
		);
	}
	return (
		<span className="inline-flex flex-wrap items-center gap-2">
			<Button
				variant="danger"
				size="sm"
				disabled={disabled}
				onClick={() => {
					setAsking(false);
					onConfirm();
				}}
			>
				Да, удалить
			</Button>
			<Button variant="secondary" size="sm" onClick={() => setAsking(false)}>
				Отмена
			</Button>
		</span>
	);
}

const TAG_TONES = {
	plain: "bg-paper text-ink",
	accent: "bg-accent-tint text-ink",
	amber: "bg-amber text-ink",
	ink: "bg-ink text-on-ink",
	success: "bg-success-tint text-ink",
	danger: "bg-danger-tint text-ink",
} as const;

/** A small sticker label: item kinds, roles, topics. */
export function Tag({
	tone = "plain",
	size = "sm",
	className,
	...props
}: ComponentProps<"span"> & { tone?: keyof typeof TAG_TONES; size?: "sm" | "md" }) {
	return (
		<span
			className={cx(
				"inline-block rounded-tag border-2 border-ink font-display font-semibold whitespace-nowrap shadow-lift-sm",
				size === "sm" ? "px-2 py-0.5 text-xs" : "px-3 py-1.5 text-sm",
				TAG_TONES[tone],
				className,
			)}
			{...props}
		/>
	);
}

/** A bordered table with a dark header row. Scrolls sideways on narrow screens. Pass `<tr>` rows. */
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
	return (
		<div className="overflow-x-auto rounded-card border-3 border-ink bg-surface shadow-lift-lg">
			<table className="w-full border-collapse text-left [&_td]:border-t-2 [&_td]:border-ink/10 [&_td]:px-4 [&_td]:py-3">
				<thead className="bg-ink text-on-ink">
					<tr>
						{head.map((title) => (
							<th
								key={title}
								className="px-4 py-3 font-display text-sm font-semibold whitespace-nowrap"
							>
								{title}
							</th>
						))}
					</tr>
				</thead>
				<tbody>{children}</tbody>
			</table>
		</div>
	);
}

export function ErrorText({ children }: { children: ReactNode }) {
	return (
		<p
			className="rounded-control border-3 border-ink bg-danger-tint px-4 py-2.5 font-semibold"
			role="alert"
		>
			{children}
		</p>
	);
}

/** Full-height centered layout for screens outside the cabinets (login, unknown URL). */
export function CenteredScreen({ children }: { children: ReactNode }) {
	return <div className="grid min-h-screen place-items-center p-4">{children}</div>;
}
