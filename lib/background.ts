import { after } from "next/server";

/** Next's `after`: the task runs once the response is out. If there is nowhere to leave it, it runs detached. */
export function inBackground(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    void task();
  }
}
