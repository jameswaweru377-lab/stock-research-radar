"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <section className="panel p-6" role="alert"><h1 className="text-xl font-bold">Research could not load</h1><button className="control mt-4" type="button" onClick={reset}>Try again</button></section>;
}
