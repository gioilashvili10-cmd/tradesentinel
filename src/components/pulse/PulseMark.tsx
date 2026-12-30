/** Realm Pulse mark: a speech bubble with a heartbeat running through it. */
export function PulseMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.4c0 4.5-4 8.1-9 8.1-1.1 0-2.2-.2-3.200-.5L4 20.800l1.300-3.900C3.900 15.400 3 13.500 3 11.4 3 6.9 7 3.3 12 3.3s9 3.6 9 8.1z" />
      <path d="M6.5 11.600h2.600l1.500-3.400 2.600 6.400 1.600-3h2.700" />
    </svg>
  );
}
