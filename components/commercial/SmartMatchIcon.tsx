export default function SmartMatchIcon({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M10 3c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <path d="M18.5 13.5v6m-3-3h6" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <circle cx="19" cy="5" r="1.1" fill="currentColor" />
    </svg>
  );
}
