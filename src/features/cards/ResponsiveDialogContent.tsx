import type { ComponentProps } from 'react';

import { SIDEBAR_QUERY, useMediaQuery } from '@/app/layout/use-media-query';
import { BottomSheetContent, cn, DialogContent } from '@/components/ui';

/** Dialog central a partir de 640px; no celular vira BottomSheet com rolagem própria. */
export function ResponsiveDialogContent({
  size = 'md',
  className,
  children,
  ...props
}: ComponentProps<typeof DialogContent>) {
  const wide = useMediaQuery(SIDEBAR_QUERY);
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
