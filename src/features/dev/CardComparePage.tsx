import { CARD_TEXTURES, CreditCard3D, type CreditCard3DData } from '@/components/card3d';
import { CreditCard3DCodex } from '@/components/card3d/CreditCard3DCodex';

const sample = {
  nickname: 'Órbita',
  bank: 'Banco Meridiano Lunar',
  brand: 'other',
  last4: '0427',
  limit: 480_000,
  closingDay: 8,
  dueDay: 15,
  theme: 'silver',
} satisfies Omit<CreditCard3DData, 'texture'>;

export function CardComparePage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-10">
      <header className="space-y-2">
        <h1 className="font-display text-primary text-3xl font-semibold">Comparação de cartões 3D</h1>
        <p className="text-muted text-sm">Clique, toque ou use Enter ou Espaço para ver o verso de cada cartão.</p>
      </header>
      {(Object.keys(CARD_TEXTURES) as CreditCard3DData['texture'][]).map((texture) => {
        const card = { ...sample, texture };
        return (
          <section key={texture} aria-labelledby={texture} className="border-border space-y-4 border-t pt-5">
            <h2 id={texture} className="font-display text-primary text-xl font-semibold">
              {CARD_TEXTURES[texture].label}
            </h2>
            <div className="grid gap-6 sm:grid-cols-2">
              <figure className="min-w-0">
                <figcaption className="text-muted mb-2 text-sm font-medium">Versão Claude</figcaption>
                <CreditCard3D card={card} />
              </figure>
              <figure className="min-w-0">
                <figcaption className="text-muted mb-2 text-sm font-medium">Versão Codex</figcaption>
                <CreditCard3DCodex card={card} />
              </figure>
            </div>
          </section>
        );
      })}
    </div>
  );
}
