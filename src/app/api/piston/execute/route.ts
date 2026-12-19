// src/app/api/piston/execute/route.ts
// Runs the editor's code on Judge0 and answers in the shape the editor already
// renders. Self-contained: no imports, no other files, no dependencies.
// Replace the current contents of this file with this file.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const JUDGE0_URL = (
    process.env.JUDGE0_API_URL ?? "https://ce.judge0.com"
).replace(/\/+$/, "");

// The ten languages listed in src/app/(root)/_constants/index.ts, by Judge0 id.
const LANGUAGE_IDS: Record<string, number> = {
    javascript: 93, // Node 18.15.0
    typescript: 94, // TypeScript 5.0.3
    python: 92, // Python 3.11.2
    java: 91, // JDK 17
    go: 95, // Go 1.18.5
    rust: 108, // Rust 1.85.0
    cpp: 54, // C++ GCC 9.2.0
    csharp: 51, // C# Mono 6.6
    ruby: 72, // Ruby 2.7.0
    swift: 83, // Swift 5.2.3
};

type Stage = {
    stdout: string;
    stderr: string;
    output: string;
    code: number | null;
    signal: string | null;
};

const emptyStage = (): Stage => ({
    stdout: "",
    stderr: "",
    output: "",
    code: null,
    signal: null,
});

function fail(message: string, status: number) {
    return Response.json({ message }, { status });
}

export async function POST(request: Request) {
    let body: Record<string, unknown> | null = null;

    try {
        body = await request.json();
    } catch {
        return fail("Request body must be valid JSON.", 400);
    }

    const language =
        typeof body?.language === "string" ? body.language.toLowerCase() : "";

    const files = Array.isArray(body?.files) ? (body.files as unknown[]) : [];
    const source = files
        .map((file) => {
            const content = (file as { content?: unknown })?.content;
            return typeof content === "string" ? content : "";
        })
        .join("\n");

    if (!language || !source.trim()) {
        return fail(
            "Expected a body like { language, files: [{ content }] }.",
            400,
        );
    }

    const languageId = LANGUAGE_IDS[language];
    if (!languageId) {
        return fail(`No runtime mapped for "${language}".`, 400);
    }

    let response: Response;
    try {
        response = await fetch(
            `${JUDGE0_URL}/submissions?base64_encoded=false&wait=true`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    source_code: source,
                    language_id: languageId,
                    stdin: typeof body?.stdin === "string" ? body.stdin : "",
                }),
                signal: AbortSignal.timeout(20000),
                cache: "no-store",
            },
        );
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return fail(`Could not reach Judge0 at ${JUDGE0_URL}: ${message}`, 502);
    }

    let data: {
        stdout?: string | null;
        stderr?: string | null;
        compile_output?: string | null;
        message?: string | null;
        error?: string;
        status?: { id?: number; description?: string };
    } | null = null;

    try {
        data = await response.json();
    } catch {
        return fail(
            `Judge0 answered ${response.status} with a non-JSON body.`,
            502,
        );
    }

    if (!response.ok) {
        if (response.status === 429) {
            return fail(
                "Judge0 is rate limiting this instance. Wait a minute, or run your own Judge0.",
                429,
            );
        }
        return fail(
            data?.error ??
                data?.message ??
                `Judge0 request failed with status ${response.status}.`,
            response.status,
        );
    }

    const statusId = Number(data?.status?.id ?? 0);
    const description = String(data?.status?.description ?? "");

    // 6 = compilation error.
    if (statusId === 6) {
        const compileError =
            data?.compile_output || description || "Compilation failed.";
        return Response.json(
            {
                language,
                version: "",
                compile: {
                    ...emptyStage(),
                    stderr: compileError,
                    output: compileError,
                    code: 1,
                },
                run: emptyStage(),
            },
            { status: 200 },
        );
    }

    // 13 = internal error, 14 = exec format error: the service failed, not the code.
    if (statusId === 13 || statusId === 14) {
        return fail(
            `Judge0 could not run the code: ${description || "internal error"}.`,
            502,
        );
    }

    // 5 = time limit exceeded.
    if (statusId === 5) {
        return Response.json(
            {
                language,
                version: "",
                run: {
                    ...emptyStage(),
                    stderr: "Time limit exceeded.",
                    output: "Time limit exceeded.",
                    code: 124,
                    signal: "SIGKILL",
                },
            },
            { status: 200 },
        );
    }

    // 7 to 12 = runtime errors, 3 = accepted.
    const failed = statusId >= 7 && statusId <= 12;
    const stdout = String(data?.stdout ?? "");
    const stderr = failed
        ? String(
              data?.stderr || data?.message || description || "Runtime error.",
          )
        : String(data?.stderr ?? "");

    return Response.json(
        {
            language,
            version: "",
            run: {
                stdout,
                stderr,
                output: stdout + stderr,
                code: failed ? 1 : 0,
                signal: null,
            },
        },
        { status: 200 },
    );
}
