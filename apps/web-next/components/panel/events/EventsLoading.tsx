export function EventsLoading({ children }: { children: string }) {
  return <div role="status">
    <b>{children}</b>
    {[0, 1, 2, 3].map(line => <div key={line} className="t-skeleton" aria-hidden="true" />)}
  </div>;
}
