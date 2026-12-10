import { type RefObject, useEffect } from "react";
import { MATERIAL_SCROLL_THRESHOLD } from "../shared/materials.ts";

/**
 * Calls `onReached` once the reader has scrolled MATERIAL_SCROLL_THRESHOLD of `ref`'s element
 * into view. A text that fits on the screen counts right away, so short materials are studied on
 * open. Waits for the element's images first: before they load, the text looks shorter than it is.
 */
export function useReadToEnd(
	ref: RefObject<HTMLElement | null>,
	enabled: boolean,
	onReached: () => void,
): void {
	useEffect(() => {
		const element = ref.current;
		if (!enabled || !element) return;

		let ready = false;
		let done = false;
		const check = () => {
			if (!ready || done) return;
			const { top, height } = element.getBoundingClientRect();
			const seen = height <= 0 ? 1 : (window.innerHeight - top) / height;
			if (seen >= MATERIAL_SCROLL_THRESHOLD) {
				done = true;
				onReached();
			}
		};

		const pending = [...element.querySelectorAll("img")].filter((img) => !img.complete);
		void Promise.all(
			pending.map(
				(img) =>
					new Promise((resolve) => {
						img.addEventListener("load", resolve, { once: true });
						img.addEventListener("error", resolve, { once: true });
					}),
			),
		).then(() => {
			ready = true;
			check();
		});

		window.addEventListener("scroll", check, { passive: true });
		window.addEventListener("resize", check);
		return () => {
			done = true;
			window.removeEventListener("scroll", check);
			window.removeEventListener("resize", check);
		};
	}, [ref, enabled, onReached]);
}
