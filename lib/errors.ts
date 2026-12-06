export function storageErrorMessage(error: unknown): string {
  const name = error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED") {
    return "This browser ran out of space for AutoLog. Nothing from this save was kept. Delete a receipt or export a backup, then try again.";
  }
  if (name === "SecurityError" || name === "InvalidStateError") {
    return "This browser blocked local storage for AutoLog. Nothing was saved.";
  }
  return "The change could not be saved. The log on this browser was left as it was.";
}

export function unavailableDatabaseMessage(): string {
  return "This browser is not allowing AutoLog to store a log. Private browsing and blocked storage can cause that. Nothing was saved.";
}
