// How the runner builds and starts a program in each language. The ids match CODE_LANGUAGES in
// src/shared/code.ts; adding a language means a package in the Dockerfile, an entry here and a
// label there.
//
// Each entry:
// - file(source): the source file name (Java needs the public class's name);
// - compile(file): argv run as the build user in the job directory, or null (no build step);
// - run(dir, file, memoryMb): argv run as the program user for each test;
// - limitAddressSpace: whether RLIMIT_AS is the memory limit. Runtimes that reserve large
//   virtual ranges up front (the JVM, V8, Go) get a heap setting from run() instead;
// - timeFactor / startupMs: interpreted and JIT languages get more time per test.

const javaClass = (source) =>
	/public\s+(?:final\s+|abstract\s+)*class\s+([A-Za-z_$][\w$]*)/.exec(source)?.[1] ?? "Main";

export const LANGUAGES = {
	c: {
		file: () => "main.c",
		compile: (file) => ["gcc", "-O2", "-std=gnu17", "-pipe", "-o", "main", file, "-lm"],
		run: (dir) => [`${dir}/main`],
		limitAddressSpace: true,
		timeFactor: 1,
		startupMs: 0,
	},
	cpp: {
		file: () => "main.cpp",
		compile: (file) => ["g++", "-O2", "-std=gnu++20", "-pipe", "-o", "main", file],
		run: (dir) => [`${dir}/main`],
		limitAddressSpace: true,
		timeFactor: 1,
		startupMs: 0,
	},
	python: {
		file: () => "main.py",
		// A syntax check only: errors show up as a compile error instead of failing every test.
		compile: (file) => [
			"python3",
			"-I",
			"-B",
			"-c",
			"import sys; compile(open(sys.argv[1], encoding='utf-8').read(), sys.argv[1], 'exec')",
			file,
		],
		run: (dir, file) => ["python3", "-I", "-B", `${dir}/${file}`],
		limitAddressSpace: true,
		timeFactor: 3,
		startupMs: 200,
	},
	javascript: {
		file: () => "main.js",
		compile: (file) => ["node", "--check", file],
		run: (dir, file, memoryMb) => ["node", `--max-old-space-size=${memoryMb}`, `${dir}/${file}`],
		limitAddressSpace: false,
		timeFactor: 2,
		startupMs: 300,
	},
	java: {
		file: (source) => `${javaClass(source)}.java`,
		compile: (file) => ["javac", "-J-Xmx512m", "-encoding", "UTF-8", file],
		run: (dir, file, memoryMb) => [
			"java",
			`-Xmx${memoryMb}m`,
			"-Xss64m",
			"-XX:+UseSerialGC",
			"-XX:TieredStopAtLevel=1",
			"-XX:-UsePerfData",
			"-cp",
			dir,
			file.replace(/\.java$/, ""),
		],
		limitAddressSpace: false,
		timeFactor: 2,
		startupMs: 1000,
	},
	go: {
		file: () => "main.go",
		compile: (file) => ["go", "build", "-o", "main", file],
		// Go's runtime reserves a large address range at start and fails under RLIMIT_AS, so its
		// heap is capped with GOMEMLIMIT instead (a soft limit; the instance's memory is the hard one).
		run: (dir, file, memoryMb) => ["env", `GOMEMLIMIT=${memoryMb}MiB`, `${dir}/main`],
		limitAddressSpace: false,
		timeFactor: 1.5,
		startupMs: 0,
	},
	rust: {
		file: () => "main.rs",
		compile: (file) => ["rustc", "-O", "--edition", "2021", "-o", "main", file],
		run: (dir) => [`${dir}/main`],
		limitAddressSpace: true,
		timeFactor: 1,
		startupMs: 0,
	},
	pascal: {
		file: () => "main.pas",
		compile: (file) => ["fpc", "-O2", "-ve", "-omain", file],
		run: (dir) => [`${dir}/main`],
		limitAddressSpace: true,
		timeFactor: 1,
		startupMs: 0,
	},
};
