import type { SVGProps } from 'react';

/**
 * Uma pá do símbolo: crescente = círculo (centro 4.58,-4.61; raio 11.51) menos círculo (centro 4.55,4.52;
 * raio 14.12). As outras três são a mesma pá girada 90°. Geometria ajustada à logo oficial (IoU 94%).
 */
const BLADE = 'M-6.896 -3.739A11.51 11.51 0 1 1 16.053 -3.673A14.121 14.121 0 0 0 -6.896 -3.739Z';

/**
 * Símbolo da marca Focus: 4 crescentes em espiral, em currentColor.
 * Quem usa (sidebar, SpiralLoader, vitrine) só define tamanho e cor.
 */
export function BrandMark({ title, ...props }: SVGProps<SVGSVGElement> & { title?: string }) {
  const decorative = !title;
  return (
    <svg
      viewBox="-16.2 -16.2 32.4 32.4"
      fill="currentColor"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? true : undefined}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {[0, 90, 180, 270].map((angle) => (
        <path key={angle} transform={`rotate(${angle})`} d={BLADE} />
      ))}
    </svg>
  );
}
