import type { ComponentProps, ReactNode } from "react";

/**
 * Small shared building blocks. Screens use Tailwind utilities directly; reach for these for the
 * pieces every screen repeats, so the cabinets look the same.
 */

/** Joins class names, skipping falsy ones. */
export function cx(...classes: Array<string | false | null | undefined>): string {
	return classes.filter(Boolean).join(" ");
}

export function PageTitle({ children }: { children: ReactNode }) {
	return <h1 className="mb-4 text-2xl font-semibold">{children}</h1>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
	return <h2 className="mt-6 mb-3 text-lg font-semibold">{children}</h2>;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			className={cx("rounded-card border border-line bg-surface px-5 py-4", className)}
			{...props}
		/>
	);
}

export function Button({
	variant = "primary",
	className,
	type = "button",
	...props
}: ComponentProps<"button"> & { variant?: "primary" | "ghost" }) {
	return (
		<button
			type={type}
			className={cx(
				"cursor-pointer rounded-lg border border-accent font-semibold disabled:cursor-default disabled:opacity-60",
				variant === "primary" ? "bg-accent px-4 py-2 text-on-accent" : "px-3 py-1 text-accent",
				className,
			)}
			{...props}
		/>
	);
}

export function TextField({
	label,
	className,
	...props
}: ComponentProps<"input"> & { label: string }) {
	return (
		<label className={cx("grid gap-1 text-sm", className)}>
			<span>{label}</span>
			<input
				className="rounded-lg border border-line bg-canvas px-3 py-2 text-base text-fg"
				{...props}
			/>
		</label>
	);
}

/** A bordered table that scrolls sideways on narrow screens. Pass the rows (`<tr>`) as children. */
export function Table({ head, children }: { head: string[]; children: ReactNode }) {
	return (
		<div className="overflow-x-auto rounded-card border border-line bg-surface">
			<table className="w-full border-collapse text-left [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5">
				<thead>
					<tr>
						{head.map((title) => (
							<th key={title} className="px-3 py-2.5 text-sm font-semibold text-muted">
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
		<p className="text-danger" role="alert">
			{children}
		</p>
	);
}

/** Full-height centered layout for screens outside the cabinets (login, unknown URL). */
export function CenteredScreen({ children }: { children: ReactNode }) {
	return <div className="grid min-h-screen place-items-center p-4">{children}</div>;
}
