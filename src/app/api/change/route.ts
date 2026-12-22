import { subscribeToUpdates } from "@/lib/events";

/** Stream shared change notifications without exposing vote or session data. */
export function GET(request: Request) {
  const { signal } = request;
  const encoder = new TextEncoder();
  let cleanup: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (signal.aborted) return controller.close();

      const send = (frame: string) => controller.enqueue(encoder.encode(frame));
      const unsubscribe = subscribeToUpdates(() => {
        send('data: {"action":"update"}\n\n');
      });
      const heartbeat = setInterval(() => send(": heartbeat\n\n"), 25_000);

      function abort() {
        cleanup();
        controller.close();
      }
      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        signal.removeEventListener("abort", abort);
      };
      signal.addEventListener("abort", abort, { once: true });
      send(": connected\n\n");
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
