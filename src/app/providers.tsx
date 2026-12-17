import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { useLayoutEffect, useState, type ReactNode } from 'react';

import { ThemeProvider, Toaster, TooltipProvider } from '@/components/ui';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { isApiMode } from '@/services/config';
import { useExternalDataSync } from '@/services/queries/sync';
import { useUiPreferences, type ReducedMotionPreference } from '@/stores/ui-preferences';

/**
 * 'user' deixa o Motion seguir o prefers-reduced-motion do sistema; 'always' reduz sempre.
 * Com redução, o Motion corta deslocamento/escala e mantém só opacidade.
 */
const motionReduced: Record<ReducedMotionPreference, 'user' | 'always'> = {
  system: 'user',
  reduce: 'always',
};

/** Invalida as consultas quando outra aba grava os dados do mock. */
function ExternalDataSync() {
  useExternalDataSync();
  return null;
}

function AppMotionConfig({ children }: { children: ReactNode }) {
  const preference = useUiPreferences((s) => s.reducedMotion);

  // <html data-motion="reduce"> liga a variante `reduce-motion:` do CSS quando o app pede redução
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (preference === 'reduce') root.dataset.motion = 'reduce';
    else delete root.dataset.motion;
  }, [preference]);

  return <MotionConfig reducedMotion={motionReduced[preference]}>{children}</MotionConfig>;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false } } }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ExternalDataSync />
      <ThemeProvider>
        <AppMotionConfig>
          <TooltipProvider>
            {isApiMode ? <AuthProvider>{children}</AuthProvider> : children}
            <Toaster />
          </TooltipProvider>
        </AppMotionConfig>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
