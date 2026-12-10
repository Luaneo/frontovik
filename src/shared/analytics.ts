import type { CourseOutline, CurrentUser } from "./api.ts";
export interface AttemptResult {
	attemptId: string;
	attemptNumber: number;
	score: number;
	maxScore: number;
	percent: number;
	passed: boolean;
	createdAt: string;
}
export interface ItemProgress {
	id: string;
	title: string;
	kind: "material" | "test";
	done: boolean;
	attemptsUsed: number;
	attempts: AttemptResult[];
}
export interface ModuleProgress {
	id: string;
	title: string;
	complete: boolean;
	completed: number;
	total: number;
	percent: number;
	items: ItemProgress[];
}
export interface CourseProgress {
	courseId: string;
	completed: number;
	total: number;
	percent: number;
	complete: boolean;
	lastActivity: string | null;
	modules: ModuleProgress[];
}
export interface StudentProgressResponse {
	course: CourseOutline;
	progress: CourseProgress;
}
export interface QuestionStatistic {
	itemId: string;
	testTitle: string;
	questionId: string;
	/** The question's text (Markdown as typed), or null if it was deleted from the bank. */
	prompt: string | null;
	responses: number;
	correctPercent: number;
	/** The lowest share of correct answers in the group, if below 100%. */
	hardest: boolean;
}
export interface TestSummary {
	attempts: number;
	passed: number;
	averageScore: number;
}
export interface GroupResultsResponse {
	group: { id: string; name: string };
	course: { id: string; title: string };
	students: { user: Pick<CurrentUser, "id" | "fullName" | "login">; progress: CourseProgress }[];
	averageProgress: number;
	tests: TestSummary;
	questions: QuestionStatistic[];
}
export interface GamificationResponse {
	points: number;
	level: number;
	levelProgress: number;
	pointsToNextLevel: number;
	achievements: { id: string; title: string; description: string; earnedAt: string | null }[];
}
export interface DashboardResponse {
	studentCount: number;
	teacherCount: number;
	groupCount: number;
	groups: {
		id: string;
		name: string;
		studentCount: number;
		averageProgress: number;
		tests: TestSummary;
	}[];
	tests: TestSummary;
	activity: { date: string; count: number }[];
}
