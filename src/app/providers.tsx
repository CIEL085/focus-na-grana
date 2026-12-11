import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { useState, type ReactNode } from 'react';

import { ThemeProvider, Toaster, TooltipProvider } from '@/components/ui';
import { useUiPreferences, type ReducedMotionPreference } from '@/stores/ui-preferences';

/**
 * 'user' deixa o Motion seguir o prefers-reduced-motion do sistema; 'always' e 'never' aplicam a
 * escolha do app. Com redução, o Motion corta deslocamento/escala e mantém só opacidade.
 */
const motionReduced: Record<ReducedMotionPreference, 'user' | 'always' | 'never'> = {
  system: 'user',
  reduce: 'always',
  normal: 'never',
};

function AppMotionConfig({ children }: { children: ReactNode }) {
  const preference = useUiPreferences((s) => s.reducedMotion);
  return <MotionConfig reducedMotion={motionReduced[preference]}>{children}</MotionConfig>;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } } }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AppMotionConfig>
          <TooltipProvider>
            {children}
            <Toaster />
          </TooltipProvider>
        </AppMotionConfig>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
