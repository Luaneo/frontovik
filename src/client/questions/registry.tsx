import type { ReactNode } from "react";
import type {
	Answer,
	AnswerMap,
	QuestionContent,
	QuestionDataMap,
	QuestionType,
	QuestionViewContent,
	QuestionViewMap,
} from "../../shared/questions.ts";
import { multipleChoiceUi, singleChoiceUi } from "./choice.tsx";
import { codeUi } from "./code.tsx";
import { matchingUi } from "./matching.tsx";
import { textAnswerUi } from "./text-answer.tsx";

export interface EditorProps<T extends QuestionType> {
	data: QuestionDataMap[T];
	onChange: (data: QuestionDataMap[T]) => void;
}
export interface SummaryProps<T extends QuestionType> {
	data: QuestionDataMap[T];
}
export interface AnswerInputProps<T extends QuestionType> {
	view: QuestionViewMap[T];
	answer: AnswerMap[T] | undefined;
	onChange: (answer: AnswerMap[T]) => void;
	/** The id of the element showing the prompt. */
	labelledBy: string;
	/** The question's id in the test (programs use it to run on the examples). */
	questionId: string;
}
export interface ReviewProps<T extends QuestionType> {
	view: QuestionViewMap[T];
	answer: AnswerMap[T] | null;
	/** The question with its answer key, when the teacher shows the detailed review (#6). */
	solution?: QuestionDataMap[T];
}

/**
 * The browser half of the question-type contract (see src/shared/questions.ts). Every type
 * supplies an authoring form, a compact summary for the bank, an answer input and a review view.
 */
export interface QuestionUi<T extends QuestionType> {
	/** Data of a new, blank question of this type. */
	empty(): QuestionDataMap[T];
	/** The type-specific part of the authoring form. */
	Editor(props: EditorProps<T>): ReactNode;
	/** The bank's compact view, with the correct answer marked. */
	Summary(props: SummaryProps<T>): ReactNode;
	/** The student's input. */
	AnswerInput(props: AnswerInputProps<T>): ReactNode;
	/** The student's answer after grading, plus the correct one when `solution` is given. */
	Review(props: ReviewProps<T>): ReactNode;
}

export const QUESTION_UI: { [T in QuestionType]: QuestionUi<T> } = {
	single_choice: singleChoiceUi,
	multiple_choice: multipleChoiceUi,
	text_answer: textAnswerUi,
	matching: matchingUi,
	code: codeUi,
};

/** The registry entry for a type. (One cast, because TS can't correlate the union.) */
function uiOf(type: QuestionType): QuestionUi<QuestionType> {
	return QUESTION_UI[type] as unknown as QuestionUi<QuestionType>;
}

export function emptyQuestion(type: QuestionType): QuestionContent {
	return { type, data: uiOf(type).empty() } as QuestionContent;
}

export function QuestionDataEditor({
	question,
	onChange,
}: {
	question: QuestionContent;
	onChange: (question: QuestionContent) => void;
}) {
	const { Editor } = uiOf(question.type);
	return (
		<Editor
			data={question.data}
			onChange={(data) => onChange({ type: question.type, data } as QuestionContent)}
		/>
	);
}

export function QuestionSummary({ question }: { question: QuestionContent }) {
	const { Summary } = uiOf(question.type);
	return <Summary data={question.data} />;
}

export function AnswerField({
	question,
	answer,
	onChange,
	labelledBy,
}: {
	question: QuestionViewContent & { id: string };
	answer: Answer | undefined;
	onChange: (answer: Answer) => void;
	labelledBy: string;
}) {
	const { AnswerInput } = uiOf(question.type);
	return (
		<AnswerInput
			view={question.view}
			answer={answer}
			onChange={onChange}
			labelledBy={labelledBy}
			questionId={question.id}
		/>
	);
}

export function AnswerReview({
	question,
	answer,
	solution,
}: {
	question: QuestionViewContent;
	answer: Answer | null;
	solution?: QuestionContent | null;
}) {
	const { Review } = uiOf(question.type);
	return (
		<Review
			view={question.view}
			answer={answer}
			solution={solution?.type === question.type ? solution.data : undefined}
		/>
	);
}
