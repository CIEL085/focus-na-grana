import { cva, type VariantProps } from 'class-variance-authority';

export const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap font-medium',
    'transition-[scale,box-shadow,background-color,border-color,color,opacity] duration-150 ease-out',
    'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    'aria-busy:cursor-progress',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-brand-500 text-on-brand hover:bg-brand-400 hover:shadow-glow active:bg-brand-600',
        secondary: 'border border-border bg-elevated text-primary hover:border-brand-500/50 hover:shadow-glow',
        ghost: 'text-primary hover:bg-primary/6 active:bg-primary/10',
        outline:
          'border border-border bg-transparent text-primary hover:border-brand-500 hover:text-brand-text hover:shadow-glow',
        danger: 'border border-danger/35 bg-danger/12 text-danger-text hover:bg-danger/18 hover:border-danger/60',
      },
      size: {
        sm: 'h-8 rounded-input px-3 text-sm [&_svg]:size-4',
        md: 'h-10 rounded-input px-4 text-sm [&_svg]:size-4',
        lg: 'h-12 rounded-input px-6 text-base [&_svg]:size-5',
      },
      block: {
        true: 'w-full',
        false: '',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md', block: false },
  },
);

export type ButtonVariantProps = VariantProps<typeof buttonVariants>;

export const iconButtonSizes = {
  sm: 'size-8 px-0',
  md: 'size-10 px-0',
  lg: 'size-12 px-0',
} as const;
