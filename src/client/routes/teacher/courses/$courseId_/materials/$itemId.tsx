import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
	isInlineImage,
	MAX_FILE_BYTES,
	type MaterialDraft,
	type MaterialFile,
	type UploadFileResponse,
} from "../../../../../../shared/materials.ts";
import { api, apiUpload, orNotFound } from "../../../../../api.ts";
import { Markdown } from "../../../../../components/Markdown.tsx";
import { NotFoundState } from "../../../../../components/states.tsx";
import {
	Button,
	Card,
	Checkbox,
	ConfirmButton,
	cx,
	ErrorText,
	PageTitle,
	TextArea,
	TextField,
} from "../../../../../components/ui.tsx";
import { materialEditorQuery } from "../../../../../queries/materials.ts";

export const Route = createFileRoute("/teacher/courses/$courseId_/materials/$itemId")({
	loader: async ({ context, params }) => {
		const { material } = await orNotFound(
			context.queryClient.ensureQueryData(materialEditorQuery(params.itemId)),
		);
		if (material.courseId !== params.courseId) throw notFound();
	},
	component: MaterialEditorPage,
	notFoundComponent: () => (
		<NotFoundState title="Материал не найден" back={<Link to="/teacher">← Мои курсы</Link>} />
	),
});

function MaterialEditorPage() {
	const { itemId } = Route.useParams();
	const { material } = useSuspenseQuery(materialEditorQuery(itemId)).data;
	// Keyed so that opening another material starts a fresh draft.
	return <MaterialEditor key={material.id} material={material} />;
}

/** Markdown that shows an image inline or links any other file. */
function snippet(file: MaterialFile): string {
	return isInlineImage(file.contentType)
		? `![${file.name}](${file.url})`
		: `[${file.name}](${file.url})`;
}

function formatSize(bytes: number): string {
	if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
	return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

function MaterialEditor({ material }: { material: MaterialDraft }) {
	const [title, setTitle] = useState(material.title);
	const [body, setBody] = useState(material.body);
	const [published, setPublished] = useState(material.published);
	const [preview, setPreview] = useState(false);
	const [saved, setSaved] = useState(false);
	const [fileError, setFileError] = useState<string | null>(null);
	const textarea = useRef<HTMLTextAreaElement>(null);
	const queryClient = useQueryClient();
	const path = `/teacher/materials/${encodeURIComponent(material.id)}`;

	const save = useMutation({
		mutationFn: () => api(path, { method: "PUT", body: { title, body, published } }),
		onSuccess: async () => {
			setSaved(true);
			await queryClient.invalidateQueries({ queryKey: ["teacher"] });
		},
	});
	const upload = useMutation({
		mutationFn: (file: File) => apiUpload<UploadFileResponse>(`${path}/files`, file),
		onSuccess: async ({ file }) => {
			insert(snippet(file));
			await queryClient.invalidateQueries({ queryKey: ["teacher", "materials", material.id] });
		},
	});
	const removeFile = useMutation({
		mutationFn: (fileId: string) =>
			api(`/teacher/files/${encodeURIComponent(fileId)}`, { method: "DELETE" }),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: ["teacher", "materials", material.id] }),
	});

	const edit = (next: string) => {
		setBody(next);
		setSaved(false);
	};
	/** Puts text at the cursor (or at the end) on its own line. */
	const insert = (text: string) => {
		const at = textarea.current?.selectionStart ?? body.length;
		const before = body.slice(0, at);
		const after = body.slice(at);
		const lead = before && !before.endsWith("\n") ? "\n\n" : "";
		edit(`${before}${lead}${text}\n\n${after.replace(/^\n+/, "")}`);
		setPreview(false);
	};

	return (
		<>
			<p className="mb-5">
				<Link to="/teacher/courses/$courseId" params={{ courseId: material.courseId }}>
					← К курсу
				</Link>
			</p>
			<PageTitle>{title || "Без названия"}</PageTitle>
			<form
				className="grid max-w-4xl grid-cols-1 gap-7 pr-2 pb-2"
				onSubmit={(event) => {
					event.preventDefault();
					save.mutate();
				}}
			>
				<Card className="grid gap-5">
					<TextField
						label="Название материала"
						value={title}
						onChange={(event) => {
							setTitle(event.target.value);
							setSaved(false);
						}}
						required
						maxLength={200}
					/>
					<div className="flex flex-wrap gap-2" role="group" aria-label="Режим редактора">
						<Button
							variant={preview ? "secondary" : "primary"}
							size="sm"
							aria-pressed={!preview}
							onClick={() => setPreview(false)}
						>
							Текст
						</Button>
						<Button
							variant={preview ? "primary" : "secondary"}
							size="sm"
							aria-pressed={preview}
							onClick={() => setPreview(true)}
						>
							Предпросмотр
						</Button>
					</div>
					{preview ? (
						<div className="min-h-40 rounded-control border-3 border-dashed border-ink/30 p-4">
							{body.trim() ? (
								<Markdown>{body}</Markdown>
							) : (
								<p className="text-muted">Пока пусто.</p>
							)}
						</div>
					) : (
						<TextArea
							ref={textarea}
							label="Текст (Markdown)"
							mono
							rows={18}
							value={body}
							onChange={(event) => edit(event.target.value)}
						/>
					)}
					<p className="text-sm text-muted">
						Markdown: <code># Заголовок</code>, <code>**жирный**</code>, <code>- список</code>,{" "}
						<code>[ссылка](https://…)</code>, блок кода — между строками <code>```</code>. HTML не
						поддерживается.
					</p>
				</Card>

				<Card className="grid gap-4">
					<h2 className="font-display text-base font-bold">Картинки и файлы</h2>
					<label className="grid min-w-0 gap-1.5 font-semibold">
						<span>Загрузить файл (до 10 МБ)</span>
						<input
							type="file"
							className={cx(
								"w-full min-w-0 rounded-control border-3 border-ink bg-paper p-2 font-medium",
								"file:mr-3 file:cursor-pointer file:rounded-tag file:border-2 file:border-ink file:bg-accent-tint file:px-3 file:py-1 file:font-semibold",
							)}
							disabled={upload.isPending}
							onChange={(event) => {
								const file = event.target.files?.[0];
								event.target.value = "";
								setFileError(null);
								if (!file) return;
								if (file.size > MAX_FILE_BYTES) {
									setFileError("Файл больше 10 МБ, загрузите файл поменьше");
									return;
								}
								upload.mutate(file);
							}}
						/>
					</label>
					<p className="text-sm text-muted">
						Картинка встанет в текст, другой файл — ссылкой для скачивания. Файлы видят только
						студенты групп, которым назначен курс.
					</p>
					{upload.isPending && <p role="status">Загружаем…</p>}
					{(fileError ?? upload.error?.message ?? removeFile.error?.message) && (
						<ErrorText>{fileError ?? upload.error?.message ?? removeFile.error?.message}</ErrorText>
					)}
					{material.files.length > 0 && (
						<ul className="grid gap-2">
							{material.files.map((file) => (
								<li
									key={file.id}
									className="flex flex-wrap items-center gap-x-3 gap-y-2 border-ink/10 pt-2 not-first:border-t-2"
								>
									<a href={file.url} target="_blank" rel="noreferrer" className="min-w-0 break-all">
										{file.name}
									</a>
									<span className="text-sm text-muted">{formatSize(file.size)}</span>
									<span className="ml-auto flex gap-2">
										<Button variant="secondary" size="sm" onClick={() => insert(snippet(file))}>
											Вставить в текст
										</Button>
										<ConfirmButton
											label={`Удалить файл «${file.name}»`}
											disabled={removeFile.isPending}
											onConfirm={() => removeFile.mutate(file.id)}
										>
											Удалить
										</ConfirmButton>
									</span>
								</li>
							))}
						</ul>
					)}
				</Card>

				<Card className="grid gap-4">
					<Checkbox
						label="Опубликован — студенты видят материал"
						checked={published}
						onChange={(event) => {
							setPublished(event.target.checked);
							setSaved(false);
						}}
					/>
					{save.isError && <ErrorText>{save.error.message}</ErrorText>}
					<div className="flex flex-wrap items-center gap-4">
						<Button type="submit" disabled={save.isPending}>
							Сохранить
						</Button>
						<span role="status" className="font-semibold text-success">
							{saved && !save.isPending ? "✓ Сохранено" : ""}
						</span>
					</div>
				</Card>
			</form>
		</>
	);
}
