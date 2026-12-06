"use client";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="rounded-lg border border-line bg-card p-6">
      <h1 className="font-display text-4xl uppercase">This page hit a problem</h1>
      <p className="mt-2">The saved log was not changed by this display error.</p>
      <button type="button" className="mt-4 h-11 rounded-md bg-amber px-4 font-semibold" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
