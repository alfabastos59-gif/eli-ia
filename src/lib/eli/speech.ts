export type AssistantActivity = "processing" | "speaking" | "executing" | null;

/** Only audible playback is interrupted by speech; processing must finish. */
export function shouldBargeIn(activity: AssistantActivity): boolean {
  return activity === "speaking";
}
