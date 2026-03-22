export function getErrorMessage(err: unknown, fallback = "Please try again."): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null) {
    const e = err as Record<string, unknown>;
    const respMsg = (e["response"] as Record<string, unknown>)?.["data"];
    if (typeof respMsg === "object" && respMsg !== null) {
      const msg = (respMsg as Record<string, unknown>)["message"];
      if (typeof msg === "string") return msg;
    }
    if (typeof e["message"] === "string") return e["message"];
  }
  return fallback;
}
