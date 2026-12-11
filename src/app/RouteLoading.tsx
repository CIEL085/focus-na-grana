import { SpiralLoader } from '@/components/ui';

/** Enquanto a primeira rota lazy carrega. */
export function RouteLoading() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <SpiralLoader size="lg" />
    </div>
  );
}
