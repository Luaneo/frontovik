import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ROLE_HOME } from "../../shared/roles.ts";
import { DemoHero } from "../components/landing-demo.tsx";
import { buttonClass } from "../components/ui.tsx";
import { meQuery } from "../queries/auth.ts";

/** "/": the public landing for visitors; signed-in users go straight to their cabinet. */
export const Route = createFileRoute("/")({
	beforeLoad: async ({ context }) => {
		const user = await context.queryClient.ensureQueryData(meQuery);
		if (user) throw redirect({ to: ROLE_HOME[user.role], replace: true });
	},
	component: LandingPage,
});

const WRAP = "mx-auto w-full max-w-295 px-4 md:px-8";

const TOPICS = [
	"Основы работы компьютера",
	"Представление информации",
	"Алгоритмы",
	"Логические операции",
	"Организация памяти",
];

const FACTS: Array<[string, string]> = [
	["Время", "Если преподаватель ограничил время, на странице теста идёт таймер."],
	["Срок и попытки", "У теста может быть срок сдачи. Число попыток тоже задаёт преподаватель."],
	[
		"Разбор ошибок",
		"Свои ошибки и правильные ответы вы увидите, если преподаватель включил подробный разбор.",
	],
	[
		"Теория",
		"Материал отмечается изученным, когда вы долистали его до конца. Это ещё не значит, что тема усвоена: для этого после теории идёт тест.",
	],
	[
		"Личный кабинет",
		"В кабинете видны назначенные курсы, процент прохождения, результаты тестов и достижения.",
	],
	["Баллы и оценка", "Игровые баллы повышают уровень. На оценку за тест они не влияют."],
];

const ROLES: Array<[string, string[]]> = [
	[
		"Студент",
		[
			"Читает теорию и проходит тесты по модулям курса.",
			"Видит свой прогресс, результаты попыток, баллы, уровень и достижения.",
		],
	],
	[
		"Преподаватель",
		[
			"Пишет материалы, прикладывает файлы, меняет порядок тем.",
			"Ведёт банк вопросов. Один вопрос можно поставить в несколько тестов.",
			"Собирает тесты в конструкторе, задаёт баллы, время, срок сдачи и число попыток.",
			"Видит результаты своих групп и статистику по каждому вопросу.",
		],
	],
	[
		"Администратор",
		[
			"Создаёт учётные записи и назначает роли.",
			"Собирает учебные группы и назначает им преподавателей.",
			"Импортирует студентов из CSV с проверкой полей и повторов.",
			"Видит общую статистику по всем группам.",
		],
	],
];

function LandingPage() {
	return (
		<div className="min-h-screen">
			<a
				href="#demo"
				className="sr-only rounded-control bg-paper px-4 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
			>
				К пробному тесту
			</a>
			<header className={`${WRAP} flex items-center justify-between gap-4 py-4`}>
				<span className="font-display text-[1.0625rem] font-extrabold tracking-[-0.01em]">
					Введение в программирование
				</span>
				<Link to="/login" className={buttonClass({ variant: "secondary", size: "sm" })}>
					Войти
				</Link>
			</header>

			<main>
				<div className={WRAP}>
					<DemoHero />
				</div>

				<Info title="Темы курса">
					<ul className="flex flex-wrap gap-x-3 gap-y-3.5 pr-1" aria-label="Темы">
						{TOPICS.map((topic) => (
							<li
								key={topic}
								className="rounded-tag border-3 border-ink bg-surface px-3.5 py-2 font-display text-sm leading-[1.3] font-semibold shadow-lift-sm odd:-rotate-[1.2deg] even:rotate-1"
							>
								{topic}
							</li>
						))}
					</ul>
					<p>
						Курс разбит на модули, в каждом есть теория и тесты. Вопросы пробного теста взяты из
						этих тем. Курс готовит к дисциплине «Алгоритмы и алгоритмические языки».
					</p>
				</Info>

				<Info title="Как проходят тесты в курсе">
					<dl className="grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-x-12 gap-y-6">
						{FACTS.map(([term, text]) => (
							<div key={term}>
								<dt className="font-display leading-[1.3] font-semibold">{term}</dt>
								<dd className="mt-1.5">{text}</dd>
							</div>
						))}
					</dl>
				</Info>

				<Info title="Кто что делает в системе">
					<div className="grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-x-12 gap-y-8">
						{ROLES.map(([role, abilities]) => (
							<div key={role}>
								<h3 className="font-display leading-[1.3] font-semibold">{role}</h3>
								<ul className="mt-3 grid gap-2.5">
									{abilities.map((ability) => (
										<li
											key={ability}
											className="relative pl-6 before:absolute before:top-[0.5em] before:left-0 before:size-2.5 before:rounded-[3px] before:border-2 before:border-ink before:bg-amber"
										>
											{ability}
										</li>
									))}
								</ul>
							</div>
						))}
					</div>
					<p>Права доступа проверяет сервер. Студент видит только свои курсы и результаты.</p>
				</Info>

				<Info title="Чего пока нет">
					<p className="rounded-control border-3 border-dashed border-ink px-4.5 py-4">
						В первой версии система не проверяет программный код. Позже, возможно, подключим Яндекс
						Контест. Рейтинга и персональных рекомендаций тоже пока нет.
					</p>
				</Info>

				<div className={WRAP}>
					<section
						aria-labelledby="enter-heading"
						className="mb-12 rounded-card bg-ink px-5 py-8 text-on-ink md:p-12"
					>
						<h2
							id="enter-heading"
							className="font-display text-2xl leading-[1.2] font-bold tracking-[-0.01em] text-balance md:text-[1.625rem]"
						>
							Остальное открывается после входа
						</h2>
						<p className="mt-3 max-w-136 text-on-ink-muted">
							Регистрации нет. Учётную запись создаёт администратор курса.
						</p>
						<Link to="/login" className={`mt-6 ${buttonClass({ onInk: true })}`}>
							Войти
						</Link>
					</section>
				</div>
			</main>

			<footer className={`${WRAP} border-t-3 border-ink pt-8 pb-24 text-[0.9375rem]`}>
				<p>Курсовой проект: веб-приложение для курса «Введение в программирование».</p>
				<ul
					className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-x-10 gap-y-3.5"
					aria-label="Команда"
				>
					<li>
						<b className="block font-semibold">Виолетта Сухинец</b>
						<span className="text-muted">админ-панель и учебная аналитика</span>
					</li>
					<li>
						<b className="block font-semibold">Иван Рознов</b>
						<span className="text-muted">архитектура и серверная часть</span>
					</li>
					<li>
						<b className="block font-semibold">Сергей Дерлугов</b>
						<span className="text-muted">интерфейсы и учебные сценарии</span>
					</li>
				</ul>
			</footer>
		</div>
	);
}

/** A landing section: the title on the left on wide screens, the text on the right. */
function Info({ title, children }: { title: string; children: ReactNode }) {
	const id = `info-${title}`;
	return (
		<div className={WRAP}>
			<section
				aria-labelledby={id}
				className="grid gap-5 border-t-3 border-ink pt-8 pb-11 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] md:gap-x-16 md:pt-10 md:pb-14"
			>
				<h2
					id={id}
					className="font-display text-2xl leading-[1.2] font-bold tracking-[-0.01em] text-balance md:text-[1.625rem]"
				>
					{title}
				</h2>
				<div className="grid min-w-0 gap-5 [&>p]:max-w-160">{children}</div>
			</section>
		</div>
	);
}
