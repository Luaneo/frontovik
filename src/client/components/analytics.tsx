import { progressBand } from "../../shared/progress.ts";
import { cx } from "./ui.tsx";

export function Percentage({ value }: { value: number }) {
	return (
		<span
			className={cx(
				"font-semibold",
				progressBand(value) === "danger"
					? "text-danger"
					: progressBand(value) === "warning"
						? "text-warning"
						: "text-success",
			)}
		>
			{Math.round(value)}%
		</span>
	);
}

export function ProgressLegend() {
	return (
		<p className="my-3 flex flex-wrap gap-4 text-sm" aria-label="Легенда результатов">
			<span className="text-danger">Ниже 50% — нужна помощь</span>
			<span className="text-warning">50–79% — в процессе</span>
			<span className="text-success">От 80% — хороший результат</span>
		</p>
	);
}

export function ProgressMeter({ value, label }: { value: number; label: string }) {
	return (
		<div className="grid gap-1">
			<div className="flex justify-between gap-4">
				<span>{label}</span>
				<Percentage value={value} />
			</div>
			<progress
				className="h-5 w-full appearance-none overflow-hidden rounded-full border-3 border-ink bg-paper [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-paper [&::-webkit-progress-value]:bg-accent"
				max={100}
				value={value}
				aria-label={label}
			>
				{Math.round(value)}%
			</progress>
		</div>
	);
}

export function formatActivity(value: string | null) {
	return value ? new Date(value).toLocaleString("ru-RU") : "Пока нет активности";
}

/** A labelled trend supplements the exact values in the accompanying table. */
export function ScoreTrend({ points }: { points: { label: string; value: number }[] }) {
	if (points.length < 2) return null;
	const width = 600;
	const height = 140;
	const coords = points.map((point, index) => ({
		x: 30 + (index * (width - 60)) / (points.length - 1),
		y: height - 20 - (point.value * (height - 40)) / 100,
		...point,
	}));
	return (
		<svg
			viewBox={`0 0 ${width} ${height}`}
			className="my-4 w-full text-accent"
			role="img"
			aria-label="Динамика результатов тестов: точные значения приведены в таблице"
		>
			<line x1="30" y1="20" x2="30" y2="120" stroke="currentColor" opacity="0.3" />
			<line x1="30" y1="120" x2="570" y2="120" stroke="currentColor" opacity="0.3" />
			<polyline
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				points={coords.map((point) => `${point.x},${point.y}`).join(" ")}
			/>
			{coords.map((point, index) => (
				<circle key={index} cx={point.x} cy={point.y} r="4" fill="currentColor">
					<title>
						{point.label}: {Math.round(point.value)}%
					</title>
				</circle>
			))}
		</svg>
	);
}
