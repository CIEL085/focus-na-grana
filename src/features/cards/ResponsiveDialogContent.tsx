import { useState, type ComponentProps } from 'react';

import { SIDEBAR_QUERY, useMediaQuery } from '@/app/layout/use-media-query';
import { BottomSheetContent, cn, DialogContent, useDialogState } from '@/components/ui';

import { frozenWhileOpen } from './card-view';

/**
 * Dialog central a partir de 640px; no celular vira BottomSheet com rolagem própria.
 * O modo é decidido ao abrir: girar o aparelho com o diálogo aberto não troca a árvore (nem apaga o formulário).
 */
export function ResponsiveDialogContent({
  size = 'md',
  className,
  children,
  ...props
}: ComponentProps<typeof DialogContent>) {
  const { open } = useDialogState();
  const live = useMediaQuery(SIDEBAR_QUERY);
  const [frozen, setFrozen] = useState(live);
  const wide = frozenWhileOpen(frozen, live, open);
  if (wide !== frozen) setFrozen(wide);

  if (wide) {
    return (
      <DialogContent size={size} className={className} {...props}>
        {children}
      </DialogContent>
    );
  }
  return (
    <BottomSheetContent {...props}>
      <div className={cn('-mx-5 overflow-y-auto px-5', className)}>{children}</div>
    </BottomSheetContent>
  );
}
