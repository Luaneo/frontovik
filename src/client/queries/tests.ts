import { queryOptions } from "@tanstack/react-query";
import type {
	AttemptResponse,
	QuestionBankResponse,
	StudentTestResponse,
	TestEditorResponse,
} from "../../shared/tests.ts";
import { api } from "../api.ts";

const id = encodeURIComponent;

/** The course's question bank, with correct answers: the owning teacher only. */
export const questionBankQuery = (courseId: string) =>
	queryOptions({
		queryKey: ["teacher", "courses", courseId, "questions"],
		queryFn: () => api<QuestionBankResponse>(`/teacher/courses/${id(courseId)}/questions`),
	});

export const testEditorQuery = (itemId: string) =>
	queryOptions({
		queryKey: ["teacher", "tests", itemId],
		queryFn: () => api<TestEditorResponse>(`/teacher/tests/${id(itemId)}`),
	});

/** A test's intro page: its size, pass mark and the student's attempts. */
export const studentTestQuery = (itemId: string) =>
	queryOptions({
		queryKey: ["student", "tests", itemId],
		queryFn: () => api<StudentTestResponse>(`/student/tests/${id(itemId)}`),
	});

export const attemptQuery = (attemptId: string) =>
	queryOptions({
		queryKey: ["student", "attempts", attemptId],
		queryFn: () => api<AttemptResponse>(`/student/attempts/${id(attemptId)}`),
	});
