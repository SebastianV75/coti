import { toErrorResponse } from "./errors";

/** What the browser sends in `Accept` to follow the work instead of waiting for a single answer. */
export const PROGRESS_TYPE = "application/x-ndjson";

/** How often it gives a sign of life while a step takes long: the browser gives up on a connection that stays silent. */
export const PULSE_MS = 10_000;

/**
 * Answers with the result of `run`, one JSON object per line: each `{ progress }` as it happens and, at the
 * end, the result or `{ error, status }`. Between lines it sends spaces, which JSON ignores, so the connection is not silent.
 *
 * Until something is reported nothing is sent, so what fails before (a cap, a session, a full queue) keeps
 * its HTTP status and what is ready at once is plain JSON. If the browser leaves, `run` still finishes.
 */
export async function streamProgress<P>(
  run: (report: (progress: P) => void) => Promise<object>,
  context: string
): Promise<Response> {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    start: (c) => void (controller = c),
    cancel: () => void (open = false),
  });
  const line = (value: object) => {
    if (open) controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
  };

  let started!: () => void;
  const reported = new Promise<"reported">((resolve) => (started = () => resolve("reported")));
  const result = run((progress) => {
    line({ progress });
    started();
  });

  const first = await Promise.race([reported, result]);
  if (first !== "reported") return Response.json(first);

  const pulse = setInterval(() => {
    if (open) controller.enqueue(encoder.encode(" "));
  }, PULSE_MS);
  void result
    .then(line, async (err) => {
      const res = toErrorResponse(err, context);
      line({ ...((await res.json()) as object), status: res.status });
    })
    .finally(() => {
      clearInterval(pulse);
      if (open) controller.close();
      open = false;
    });
  // no-transform: a proxy that compresses would hold the lines until the end.
  return new Response(body, {
    headers: { "Content-Type": PROGRESS_TYPE, "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
}
