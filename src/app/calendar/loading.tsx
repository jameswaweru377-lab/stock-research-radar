export default function LoadingCalendar() {
  return <div className="space-y-4" role="status" aria-live="polite">
    <h1 className="text-3xl font-semibold tracking-tight">Earnings &amp; events calendar</h1>
    <div className="panel p-5"><p className="muted">Checking available calendar evidence. No dates are inferred while the feed loads.</p></div>
  </div>;
}
