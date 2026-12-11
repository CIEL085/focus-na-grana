import { motion } from 'motion/react';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { useId, useMemo, type ComponentProps } from 'react';

import { cn } from './cn';
import { springs } from './motion';
import { TabsStateContext, useTabsState } from './tabs-context';
import { useControllableState } from './use-controllable-state';

type TabsProps = Omit<ComponentProps<typeof TabsPrimitive.Root>, 'value' | 'defaultValue' | 'onValueChange'> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
};

export function Tabs({ value, defaultValue = '', onValueChange, ...props }: TabsProps) {
  const [current, setCurrent] = useControllableState({ value, defaultValue, onChange: onValueChange });
  const indicatorId = useId();
  const state = useMemo(() => ({ value: current, indicatorId }), [current, indicatorId]);
  return (
    <TabsStateContext value={state}>
      <TabsPrimitive.Root value={current} onValueChange={setCurrent} {...props} />
    </TabsStateContext>
  );
}

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'border-border flex max-w-full items-center gap-1 overflow-x-auto overflow-y-hidden border-b',
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, children, value, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  const state = useTabsState();
  const active = state.value === value;
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cn(
        'text-muted relative -mb-px flex h-10 shrink-0 items-center gap-2 px-3 text-sm font-medium whitespace-nowrap',
        'hover:text-primary transition-colors duration-150 data-[state=active]:text-primary',
        'disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4',
        // a lista corta o que passa da borda: o anel de foco fica por dentro da aba
        'focus-visible:-outline-offset-2',
        className,
      )}
      {...props}
    >
      {children}
      {active ? (
        <motion.span
          aria-hidden
          layoutId={`${state.indicatorId}-aba`}
          transition={springs.snappy}
          className="bg-brand-500 absolute inset-x-2 bottom-0 h-0.5 rounded-full"
        />
      ) : null}
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  // O painel recebe foco pelo Tab (tabIndex=0 do Radix): mantém o anel de foco global (:focus-visible)
  return <TabsPrimitive.Content className={cn('rounded-input pt-5', className)} {...props} />;
}
