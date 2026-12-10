import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Renders a teacher's Markdown safely. This is the ONLY way to show material text — never use
 * dangerouslySetInnerHTML for it.
 * - Raw HTML in the source is dropped (`skipHtml`), so `<script>` or `onerror=` can't run.
 * - react-markdown's default URL filter removes `javascript:` and other unsafe link targets.
 * - Headings move one level down: the page's <h1> is the material title.
 * Looks come from the `.markdown` rules in styles.css (we don't own these elements' markup).
 */
export function Markdown({ children }: { children: string }) {
	return (
		<div className="markdown">
			<ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={COMPONENTS}>
				{children}
			</ReactMarkdown>
		</div>
	);
}

/** react-markdown passes its syntax-tree `node` along; it must not reach the DOM. */
function dom<P extends { node?: unknown }>({ node, ...props }: P): Omit<P, "node"> {
	void node;
	return props;
}

function isExternal(href: string | undefined): boolean {
	return !!href && /^https?:\/\//i.test(href) && !href.startsWith(window.location.origin);
}

const COMPONENTS: Components = {
	h1: (props) => <h2 {...dom(props)} />,
	h2: (props) => <h3 {...dom(props)} />,
	h3: (props) => <h4 {...dom(props)} />,
	h4: (props) => <h5 {...dom(props)} />,
	h5: (props) => <h6 {...dom(props)} />,
	a: (props) =>
		isExternal(props.href) ? (
			<a {...dom(props)} target="_blank" rel="noopener noreferrer" />
		) : (
			<a {...dom(props)} />
		),
	// Eager on purpose: the "read to the end" check waits for images to know the text's height.
	img: (props) => <img {...dom(props)} alt={props.alt ?? ""} decoding="async" />,
	table: (props) => (
		<div className="markdown-table">
			<table {...dom(props)} />
		</div>
	),
};
