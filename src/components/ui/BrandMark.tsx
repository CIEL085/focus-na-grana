import type { SVGProps } from 'react';

/** Uma pá da espiral; as outras três são a mesma pá girada 90°. */
const BLADE = 'M16 16C12.6 11.4 13.4 4.2 21.4 1.8C27.2 6.6 25.6 13.6 16 16Z';

/**
 * Símbolo da marca: espiral de 4 pás em currentColor.
 * PROVISÓRIO até chegar a logo oficial: troque só o desenho deste arquivo; quem usa
 * (sidebar, SpiralLoader, vitrine) continua igual.
 */
export function BrandMark({ title, ...props }: SVGProps<SVGSVGElement> & { title?: string }) {
  const decorative = !title;
  return (
    <svg
      viewBox="0 0 32 32"
      fill="currentColor"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? true : undefined}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {[0, 90, 180, 270].map((angle) => (
        <path key={angle} transform={`rotate(${angle} 16 16)`} d={BLADE} />
      ))}
    </svg>
  );
}
