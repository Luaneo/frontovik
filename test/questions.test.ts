import { describe, expect, it } from "vitest";
import { gradeAttempt, isAnswered, type QuestionContent, toView } from "../src/shared/questions.ts";

const question = (
	id: string,
	correct: string,
	points = 1,
): QuestionContent & { id: string; points: number } => ({
	id,
	points,
	type: "single_choice",
	data: {
		options: [
			{ id: "a", text: "A" },
			{ id: "b", text: "B" },
		],
		correctOptionId: correct,
	},
});

describe("single choice grading", () => {
	it("gives full points only for the correct option", () => {
		const grade = gradeAttempt(
			[question("q1", "a", 2), question("q2", "b", 3)],
			{ q1: "a", q2: "a" },
			60,
		);
		expect(grade).toEqual({
			score: 2,
			maxScore: 5,
			passed: false,
			correctCount: 1,
			questions: [
				{ questionId: "q1", pointsEarned: 2, maxPoints: 2, correct: true },
				{ questionId: "q2", pointsEarned: 0, maxPoints: 3, correct: false },
			],
		});
	});

	it("counts a missing, empty or unknown answer as wrong", () => {
		const grade = gradeAttempt(
			[question("q1", "a"), question("q2", "a"), question("q3", "a")],
			{ q2: "", q3: "zzz" },
			60,
		);
		expect(grade.score).toBe(0);
		expect(grade.correctCount).toBe(0);
		expect(isAnswered("single_choice", undefined)).toBe(false);
		expect(isAnswered("single_choice", "")).toBe(false);
		expect(isAnswered("single_choice", "a")).toBe(true);
	});

	it("passes at the pass mark exactly, without rounding the percentage", () => {
		const questions = [question("q1", "a", 3), question("q2", "a", 2)];
		expect(gradeAttempt(questions, { q1: "a" }, 60).passed).toBe(true); // 60%
		expect(gradeAttempt(questions, { q1: "a" }, 61).passed).toBe(false);
		// 2 of 3 is 66.67%: passes 66, fails 67.
		const thirds = [question("q1", "a"), question("q2", "a"), question("q3", "a")];
		expect(gradeAttempt(thirds, { q1: "a", q2: "a" }, 66).passed).toBe(true);
		expect(gradeAttempt(thirds, { q1: "a", q2: "a" }, 67).passed).toBe(false);
		expect(gradeAttempt([], {}, 60).passed).toBe(false);
	});

	it("hides the correct answer in the student's view", () => {
		const view = toView(question("q1", "b"));
		expect(view).toEqual({
			type: "single_choice",
			view: { options: question("q1", "b").data.options },
		});
		expect(JSON.stringify(view)).not.toContain("correct");
	});
});
