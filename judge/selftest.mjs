// Self-test of the runner, run inside the image (CI does this on every push):
//   docker run --rm --cap-add NET_ADMIN judge node /judge/selftest.mjs
// It starts the server in-process and checks every language, the verdicts and the isolation.
// NET_ADMIN lets the runner set up its firewall, which the network checks are about.
import { spawnSync } from "node:child_process";
import { createRunnerServer } from "./runner.mjs";

const server = createRunnerServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const headers = { "content-type": "application/json" };
if (process.env.JUDGE_TOKEN) headers.authorization = `Bearer ${process.env.JUDGE_TOKEN}`;
const health = await (await fetch(`${base}/health`, { headers })).json();

async function run(language, source, inputs = ["2 3\n"], limits = {}) {
	const response = await fetch(`${base}/run`, {
		method: "POST",
		headers,
		body: JSON.stringify({
			language,
			source,
			inputs,
			timeLimitMs: 1000,
			memoryLimitMb: 256,
			...limits,
		}),
	});
	if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
	return response.json();
}

const SUM = {
	c: `#include <stdio.h>
int main(void) { long a, b; if (scanf("%ld %ld", &a, &b) != 2) return 1; printf("%ld\\n", a + b); return 0; }`,
	cpp: `#include <iostream>
int main() { long long a, b; std::cin >> a >> b; std::cout << a + b << "\\n"; }`,
	python: `a, b = map(int, input().split())
print(a + b)`,
	javascript: `const [a, b] = require("fs").readFileSync(0, "utf8").trim().split(/\\s+/).map(Number);
console.log(a + b);`,
	java: `import java.util.Scanner;
public class Solution {
	public static void main(String[] args) {
		Scanner in = new Scanner(System.in);
		long a = in.nextLong(), b = in.nextLong();
		System.out.println(a + b);
	}
}`,
	go: `package main
import "fmt"
func main() { var a, b int64; fmt.Scan(&a, &b); fmt.Println(a + b) }`,
	rust: `use std::io::Read;
fn main() {
	let mut s = String::new();
	std::io::stdin().read_to_string(&mut s).unwrap();
	let v: Vec<i64> = s.split_whitespace().map(|x| x.parse().unwrap()).collect();
	println!("{}", v[0] + v[1]);
}`,
	pascal: `var a, b: int64;
begin
	readln(a, b);
	writeln(a + b);
end.`,
};

const C = (body, includes = "") =>
	`#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n#include <unistd.h>\n#include <signal.h>\n${includes}\nint main(void) { ${body} }`;

let failures = 0;
async function check(name, job, expect) {
	const started = performance.now();
	try {
		const result = await job();
		const problem = expect(result);
		const ms = Math.round(performance.now() - started);
		if (problem) {
			failures++;
			console.log(`✗ ${name} (${ms} ms): ${problem}\n  ${JSON.stringify(result).slice(0, 600)}`);
		} else {
			console.log(`✓ ${name} (${ms} ms)`);
		}
	} catch (error) {
		failures++;
		console.log(`✗ ${name}: ${error}`);
	}
}

const firstRun = (result) => result.runs[0] ?? {};
const status = (want) => (result) => {
	if (!result.compile.ok) return `compile failed: ${result.compile.output}`;
	const got = firstRun(result).status;
	return got === want ? null : `status ${got}, want ${want}`;
};
const prints = (want) => (result) => {
	if (!result.compile.ok) return `compile failed: ${result.compile.output}`;
	const run = firstRun(result);
	return run.status === "ok" && run.stdout.trim() === want
		? null
		: `${run.status}: ${JSON.stringify(run.stdout)} ${run.stderr}`;
};

for (const [language, source] of Object.entries(SUM)) {
	await check(
		`${language}: sums two numbers`,
		() => run(language, source, ["2 3\n", "-7 10\n"]),
		(result) => {
			if (!result.compile.ok) return `compile failed: ${result.compile.output}`;
			const outs = result.runs.map((r) => `${r.status}:${r.stdout.trim()}`).join(" ");
			return outs === "ok:5 ok:3" ? null : outs;
		},
	);
}

await check(
	"compile error is reported",
	() => run("c", "int main( {"),
	(result) =>
		!result.compile.ok && result.compile.output.includes("error") && result.runs.length === 0
			? null
			: "expected a compile error",
);
await check(
	"python syntax error is a compile error",
	() => run("python", "print(1"),
	(result) => (result.compile.ok ? "expected a compile error" : null),
);
await check("infinite loop times out", () => run("c", C("for (;;) {}")), status("timeout"));
await check(
	"non-zero exit is a runtime error",
	() => run("c", C("return 3;")),
	status("runtime_error"),
);
await check(
	"flood of output is cut",
	() => run("c", C('for (;;) puts("xxxxxxxxxxxxxxxx");')),
	status("output_limit"),
);
await check(
	"memory over the limit is refused",
	() =>
		run(
			"c",
			C(
				'char *p = malloc(512u << 20); if (!p) { puts("nomem"); return 0; } memset(p, 1, 512u << 20); puts("got"); return 0;',
			),
			["\n"],
			{ memoryLimitMb: 64 },
		),
	prints("nomem"),
);
await check(
	"cannot read the server's environment",
	() => run("c", C('FILE *f = fopen("/proc/1/environ", "r"); puts(f ? "leak" : "ok"); return 0;')),
	prints("ok"),
);
await check(
	"cannot kill the server",
	() => run("c", C('puts(kill(1, SIGKILL) == 0 ? "killed" : "ok"); return 0;')),
	prints("ok"),
);
await check(
	"cannot write outside its work directory",
	() =>
		run(
			"c",
			C(
				'FILE *a = fopen("/jobs/x", "w"); FILE *b = fopen("../main.c", "w"); FILE *c = fopen("../evil", "w"); puts(a || b || c ? "wrote" : "ok"); return 0;',
			),
		),
	prints("ok"),
);
await check(
	"can write in its work directory",
	() => run("c", C('FILE *f = fopen("data.txt", "w"); puts(f ? "ok" : "no"); return 0;')),
	prints("ok"),
);
await check(
	"fork bomb is contained",
	() => run("c", C("for (;;) fork();")),
	(result) => (result.compile.ok ? null : "compile failed"),
);
await check(
	"background processes are killed after the job",
	() => run("c", C('if (fork() == 0) { setsid(); sleep(30); return 0; } puts("done"); return 0;')),
	(result) => {
		const left = spawnSync("pgrep", ["-u", "judge-run"]).status === 0;
		return left ? "a judge-run process survived" : prints("done")(result);
	},
);
await check(
	"cannot gain privileges through setuid programs",
	() =>
		run(
			"python",
			"print([l.split()[1] for l in open('/proc/self/status') if l.startswith('NoNewPrivs')][0])",
		),
	prints("1"),
);
await check(
	"the runner's firewall is on",
	async () => health,
	(got) => (got.network === "firewall" ? null : "start the container with --cap-add NET_ADMIN"),
);
// Python reports how a connection ended; "open" would mean the program has a network.
const CONNECT = (host, port) => `import socket
try:
    socket.create_connection(("${host}", ${port}), 3).close()
    print("open")
except OSError:
    print("blocked")`;
await check(
	"a program cannot reach the internet",
	() => run("python", CONNECT("1.1.1.1", 443), ["\n"], { timeLimitMs: 5000 }),
	prints("blocked"),
);
await check(
	"a program cannot call the runner itself",
	() => run("python", CONNECT("127.0.0.1", server.address().port), ["\n"], { timeLimitMs: 5000 }),
	prints("blocked"),
);
await check(
	"the compiler cannot use the network either",
	// A Go program that would need a module from the internet must fail to build, and fast.
	() => run("go", 'package main\nimport _ "example.com/nothing"\nfunc main() {}'),
	(result) => (result.compile.ok ? "it compiled" : null),
);
await check(
	"a job's tests share a time budget",
	async () => {
		process.env.JUDGE_RUNS_MS = "1500";
		try {
			return await run("c", C("for (;;) {}"), ["\n", "\n", "\n", "\n"]);
		} finally {
			delete process.env.JUDGE_RUNS_MS;
		}
	},
	(result) => {
		if (result.runs.length !== 4) return `${result.runs.length} runs, want 4`;
		if (result.runs.some((r) => r.status !== "timeout")) return "every test must time out";
		// The first ran its full second, the second what was left, the rest didn't start.
		return result.runs[2].timeMs === 0 && result.runs[3].timeMs === 0
			? null
			: "tests ran after the budget was spent";
	},
);
await check("the server still works afterwards", () => run("c", SUM.c), prints("5"));
await check(
	"files in /tmp do not survive a job",
	async () => {
		await run(
			"c",
			C('FILE *f = fopen("/tmp/secret", "w"); fputs("x", f); fclose(f); puts("ok"); return 0;'),
		);
		return run("c", C('puts(fopen("/tmp/secret", "r") ? "found" : "ok"); return 0;'));
	},
	prints("ok"),
);
await check(
	"python gets more time than C",
	() => run("python", "import time\ntime.sleep(1.5)\nprint('ok')", ["\n"], { timeLimitMs: 1000 }),
	prints("ok"),
);

server.close();
console.log(
	failures === 0 ? "\nAll runner checks passed." : `\n${failures} runner check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
