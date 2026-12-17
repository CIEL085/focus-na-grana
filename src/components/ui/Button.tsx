import { Slot } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';

import { buttonVariants, iconButtonSizes, type ButtonVariantProps } from './button-variants';
import { cn } from './cn';
import { SpiralLoader } from './SpiralLoader';
import { usePressableClasses } from './use-motion-classes';
import { useOnlineStatus } from './use-online-status';

export interface ButtonProps extends ComponentProps<'button'>, ButtonVariantProps {
  /** Renderiza o filho (ex.: um <Link>) com a aparência do botão. */
  asChild?: boolean;
  /** Mostra a espiral, desabilita o clique e marca aria-busy. */
  loading?: boolean;
  /** Ícone antes do texto (trocado pela espiral durante o loading). */
  icon?: ReactNode;
  /**
   * Desabilita o botão sem conexão (não há fila offline: a alteração não seria salva). Padrão: ligado nos
   * botões `type="submit"`; passe `true` em botões de confirmação que gravam (ex.: excluir).
   */
  needsConnection?: boolean;
}

export function Button({
  className,
  variant,
  size,
  block,
  asChild = false,
  loading = false,
  icon,
  disabled: disabledProp,
  needsConnection,
  children,
  type,
  ...props
}: ButtonProps) {
  const pressable = usePressableClasses();
  const online = useOnlineStatus();
  const disabled = disabledProp === true || ((needsConnection ?? type === 'submit') && !online);
  const classes = cn(buttonVariants({ variant, size, block }), pressable, className);

  if (asChild) {
    // O filho (ex.: <a>) não tem `disabled`: inativo vira aria-disabled, sai do Tab e ignora clique e Enter
    const inactive = disabled || loading;
    return (
      <Slot.Root
        className={classes}
        {...props}
        aria-disabled={inactive || undefined}
        aria-busy={loading || undefined}
        tabIndex={inactive ? -1 : props.tabIndex}
        onClick={
          inactive
            ? (event) => {
                event.preventDefault();
                event.stopPropagation();
              }
            : props.onClick
        }
      >
        {children}
      </Slot.Root>
    );
  }

  return (
    <button
      type={type ?? 'button'}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <SpiralLoader size="xs" tone="current" label={null} /> : icon}
      {children}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonProps, 'icon' | 'block' | 'aria-label'> {
  /** Nome acessível obrigatório: o botão só tem ícone. */
  label: string;
}

/** Botão quadrado só com ícone. O `label` vira aria-label. */
export function IconButton({
  label,
  size = 'md',
  variant = 'ghost',
  className,
  children,
  loading,
  ...props
}: IconButtonProps) {
  const sizeKey = size ?? 'md';
  return (
    <Button
      aria-label={label}
      variant={variant}
      size={sizeKey}
      loading={loading ?? false}
      className={cn(iconButtonSizes[sizeKey], className)}
      {...props}
    >
      {loading ? null : children}
    </Button>
  );
}
