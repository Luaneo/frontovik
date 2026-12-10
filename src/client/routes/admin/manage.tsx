import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import type {
	ManagedUser,
	ManagedGroup,
	ManagementResponse,
	SaveUserRequest,
	CsvPreviewResponse,
	CsvConfirmResponse,
	CsvDownloadResponse,
} from "../../../shared/admin.ts";
import { ROLES, ROLE_LABELS, type Role } from "../../../shared/roles.ts";
import { api } from "../../api.ts";
import {
	Button,
	Card,
	ErrorText,
	PageTitle,
	SectionTitle,
	Table,
	TextField,
} from "../../components/ui.tsx";
import { adminManagementQuery } from "../../queries/admin-management.ts";
export const Route = createFileRoute("/admin/manage")({
	loader: ({ context }) => context.queryClient.ensureQueryData(adminManagementQuery),
	component: Management,
});
function Management() {
	const data = useSuspenseQuery(adminManagementQuery).data;
	const [user, setUser] = useState<ManagedUser | null | undefined>(undefined),
		[group, setGroup] = useState<ManagedGroup | null | undefined>(undefined);
	return (
		<>
			<PageTitle>Пользователи и группы</PageTitle>
			<Link to="/admin">Статистика</Link>
			<SectionTitle>Пользователи</SectionTitle>
			<Button onClick={() => setUser(null)}>Создать пользователя</Button>
			{user !== undefined && (
				<UserEditor key={user?.id ?? "new"} user={user} close={() => setUser(undefined)} />
			)}
			<Table head={["ФИО", "Логин", "Роль", "Статус", "Действия"]}>
				{data.users.map((u) => (
					<tr key={u.id}>
						<td>{u.fullName}</td>
						<td>{u.login}</td>
						<td>{ROLE_LABELS[u.role]}</td>
						<td>{u.active ? "Активен" : "Отключён"}</td>
						<td>
							<Button variant="secondary" size="sm" onClick={() => setUser(u)}>
								Изменить {u.login}
							</Button>
						</td>
					</tr>
				))}
			</Table>
			<SectionTitle>Группы</SectionTitle>
			<Button onClick={() => setGroup(null)}>Создать группу</Button>
			{group !== undefined && (
				<GroupEditor
					key={group?.id ?? "new"}
					group={group}
					data={data}
					close={() => setGroup(undefined)}
				/>
			)}
			<Table head={["Группа", "Студентов", "Действия"]}>
				{data.groups.map((g) => (
					<tr key={g.id}>
						<td>{g.name}</td>
						<td>{g.studentIds.length}</td>
						<td>
							<Button variant="secondary" size="sm" onClick={() => setGroup(g)}>
								Настроить {g.name}
							</Button>
						</td>
					</tr>
				))}
			</Table>
			<SectionTitle>Импорт студентов</SectionTitle>
			<CsvImport groups={data.groups} />
		</>
	);
}
function UserEditor({ user, close }: { user: ManagedUser | null; close: () => void }) {
	const client = useQueryClient();
	const [form, setForm] = useState<SaveUserRequest>(
		user
			? { login: user.login, fullName: user.fullName, role: user.role, active: user.active }
			: { login: "", fullName: "", role: "student", active: true },
	);
	const [password, setPassword] = useState("");
	const save = useMutation({
		mutationFn: () =>
			api(user ? `/admin/users/${user.id}` : "/admin/users", {
				method: user ? "PATCH" : "POST",
				body: { ...form, ...(password ? { password } : {}) },
			}),
		onSuccess: async () => {
			await client.invalidateQueries();
			close();
		},
	});
	return (
		<Card className="my-4">
			<form
				className="grid gap-3"
				onSubmit={(e) => {
					e.preventDefault();
					save.mutate();
				}}
			>
				<h3>{user ? "Изменить пользователя" : "Новый пользователь"}</h3>
				<TextField
					label="Логин"
					required
					pattern="[a-zA-Z0-9._-]+"
					maxLength={100}
					value={form.login}
					onChange={(e) => setForm({ ...form, login: e.target.value })}
				/>
				<TextField
					label="ФИО"
					required
					maxLength={200}
					value={form.fullName}
					onChange={(e) => setForm({ ...form, fullName: e.target.value })}
				/>
				<label>
					Роль{" "}
					<select
						value={form.role}
						onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
					>
						{ROLES.map((r) => (
							<option key={r} value={r}>
								{ROLE_LABELS[r]}
							</option>
						))}
					</select>
				</label>
				<label>
					<input
						type="checkbox"
						checked={form.active}
						onChange={(e) => setForm({ ...form, active: e.target.checked })}
					/>{" "}
					Учётная запись активна
				</label>
				<TextField
					label={user ? "Новый пароль (пусто — оставить прежний)" : "Пароль"}
					type="password"
					autoComplete="new-password"
					required={!user}
					minLength={8}
					maxLength={200}
					value={password}
					onChange={(e) => setPassword(e.target.value)}
				/>
				{save.error && <ErrorText>{save.error.message}</ErrorText>}
				<div className="flex gap-3">
					<Button type="submit" disabled={save.isPending}>
						Сохранить пользователя
					</Button>
					<Button variant="secondary" onClick={close}>
						Отмена
					</Button>
				</div>
			</form>
		</Card>
	);
}
function GroupEditor({
	group,
	data,
	close,
}: {
	group: ManagedGroup | null;
	data: ManagementResponse;
	close: () => void;
}) {
	const client = useQueryClient();
	const [name, setName] = useState(group?.name ?? "");
	const [students, setStudents] = useState(group?.studentIds ?? []),
		[teachers, setTeachers] = useState(group?.teacherIds ?? []),
		[courses, setCourses] = useState(group?.courseIds ?? []);
	const save = useMutation({
		mutationFn: () =>
			api(group ? `/admin/groups/${group.id}` : "/admin/groups", {
				method: group ? "PUT" : "POST",
				body: group
					? { name, studentIds: students, teacherIds: teachers, courseIds: courses }
					: { name },
			}),
		onSuccess: async () => {
			await client.invalidateQueries();
			close();
		},
	});
	const toggle = (values: string[], id: string, checked: boolean) =>
		checked ? [...values, id] : values.filter((v) => v !== id);
	return (
		<Card className="my-4">
			<form
				className="grid gap-3"
				onSubmit={(e) => {
					e.preventDefault();
					save.mutate();
				}}
			>
				<TextField
					label="Название группы"
					value={name}
					onChange={(e) => setName(e.target.value)}
					required
					maxLength={200}
				/>
				{group && (
					<>
						<fieldset>
							<legend>Студенты (выбор переносит из прежней группы)</legend>
							{data.users
								.filter((u) => u.role === "student" && (u.active || students.includes(u.id)))
								.map((u) => (
									<label className="block" key={u.id}>
										<input
											type="checkbox"
											checked={students.includes(u.id)}
											onChange={(e) => setStudents(toggle(students, u.id, e.target.checked))}
										/>{" "}
										{u.fullName}
										{!u.active ? " (отключён — снимите выбор)" : ""}
									</label>
								))}
						</fieldset>
						<fieldset>
							<legend>Преподаватели</legend>
							{data.users
								.filter((u) => u.role === "teacher" && (u.active || teachers.includes(u.id)))
								.map((u) => (
									<label className="block" key={u.id}>
										<input
											type="checkbox"
											checked={teachers.includes(u.id)}
											onChange={(e) => setTeachers(toggle(teachers, u.id, e.target.checked))}
										/>{" "}
										{u.fullName}
										{!u.active ? " (отключён — снимите выбор)" : ""}
									</label>
								))}
						</fieldset>
						<fieldset>
							<legend>Курсы</legend>
							{data.courses.map((c) => (
								<label className="block" key={c.id}>
									<input
										type="checkbox"
										checked={courses.includes(c.id)}
										onChange={(e) => setCourses(toggle(courses, c.id, e.target.checked))}
									/>{" "}
									{c.title}
								</label>
							))}
						</fieldset>
					</>
				)}
				{save.error && <ErrorText>{save.error.message}</ErrorText>}
				<div className="flex gap-3">
					<Button type="submit" disabled={save.isPending}>
						Сохранить группу
					</Button>
					<Button variant="secondary" onClick={close}>
						Отмена
					</Button>
				</div>
			</form>
		</Card>
	);
}
function CsvImport({ groups }: { groups: ManagedGroup[] }) {
	const client = useQueryClient();
	const [groupId, setGroupId] = useState(groups[0]?.id ?? "");
	const [csv, setCsv] = useState("");
	const [fileError, setFileError] = useState("");
	const preview = useMutation({
		mutationFn: () =>
			api<CsvPreviewResponse>(`/admin/groups/${groupId}/import/preview`, {
				method: "POST",
				body: { csv },
			}),
	});
	const confirm = useMutation({
		mutationFn: (id: string) =>
			api<CsvConfirmResponse>(`/admin/imports/${id}/confirm`, { method: "POST" }),
		onSuccess: () => client.invalidateQueries(),
	});
	const download = useMutation({
		mutationFn: (id: string) =>
			api<CsvDownloadResponse>(`/admin/imports/${id}/download`, { method: "POST" }),
		onSuccess: ({ csv: content }) => {
			const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
			const a = document.createElement("a");
			a.href = url;
			a.download = "student-passwords.csv";
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		},
	});
	const reset = () => {
		preview.reset();
		confirm.reset();
		download.reset();
	};
	return (
		<Card className="grid gap-3">
			<p>
				UTF-8 CSV с заголовком login,fullName. Допустимы запятая и точка с запятой; максимум 200
				строк. После подтверждения скачайте пароли один раз в течение часа.
			</p>
			<label>
				Группа для импорта{" "}
				<select
					disabled={preview.isPending || confirm.isPending || download.isPending}
					value={groupId}
					onChange={(e) => {
						setGroupId(e.target.value);
						reset();
					}}
				>
					{groups.map((g) => (
						<option value={g.id} key={g.id}>
							{g.name}
						</option>
					))}
				</select>
			</label>
			<TextField
				label="Файл CSV"
				type="file"
				accept=".csv,text/csv"
				disabled={preview.isPending || confirm.isPending || download.isPending}
				onChange={async (e) => {
					reset();
					setCsv("");
					setFileError("");
					const file = e.target.files?.[0];
					if (!file) return;
					if (file.size > 200000) {
						setFileError("Файл слишком большой (максимум 200 КБ)");
						return;
					}
					try {
						setCsv(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
					} catch {
						setFileError("Сохраните файл в кодировке UTF-8");
					}
				}}
			/>
			{fileError && <ErrorText>{fileError}</ErrorText>}
			<Button
				disabled={
					!csv || !groupId || preview.isPending || confirm.isPending || Boolean(confirm.data)
				}
				onClick={() => preview.mutate()}
			>
				Предпросмотр импорта
			</Button>
			{preview.data && (
				<>
					<Table head={["Строка", "Логин", "ФИО", "Проверка"]}>
						{preview.data.rows.map((r) => (
							<tr key={r.line}>
								<td>{r.line}</td>
								<td>{r.login}</td>
								<td>{r.fullName}</td>
								<td>{r.errors.join("; ") || "Готово"}</td>
							</tr>
						))}
					</Table>
					<Button
						disabled={!preview.data.valid || confirm.isPending || Boolean(confirm.data)}
						onClick={() => confirm.mutate(preview.data!.id)}
					>
						Подтвердить создание аккаунтов
					</Button>
				</>
			)}
			{confirm.data && (
				<>
					<p role="status">Создано аккаунтов: {confirm.data.created}</p>
					<Button
						disabled={download.isPending || download.isSuccess}
						onClick={() => download.mutate(confirm.data!.id)}
					>
						{download.isSuccess ? "Пароли скачаны" : "Скачать пароли (один раз)"}
					</Button>
				</>
			)}
			{[preview.error, confirm.error, download.error].filter(Boolean).map((e, i) => (
				<ErrorText key={i}>{e?.message}</ErrorText>
			))}
		</Card>
	);
}
