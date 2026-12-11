/** Base visual compartilhada por Input, Textarea e SelectTrigger. */
export const fieldBaseClasses = [
  'w-full rounded-input border border-border-control bg-surface text-primary text-sm',
  'placeholder:text-muted transition-[border-color,box-shadow,background-color] duration-150',
  'hover:border-muted',
  'focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand-500/25',
  'disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border-control',
  'aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/25',
].join(' ');
