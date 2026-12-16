"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <section className="d-hero page-cover" data-kind="energy" role="alert"><div><h1>This page could not load</h1><p>Something went wrong on our side. Trying again often fixes it.</p><button className="d-btn" type="button" onClick={reset}>Try again</button></div></section>;
}
