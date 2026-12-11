import { CircleExclamationPoint } from 'lucide-react';
import { useId, useMemo, type ReactNode } from 'react';

import { cn } from './cn';
import { FormFieldContext, type FormFieldContextValue } from './form-field-context';
import { Label } from './Label';

export interface FormFieldProps {
  label: ReactNode;
  /** Texto de apoio abaixo do label. */
  description?: ReactNode;
  /** Mensagem de erro (ex.: `errors.amount?.message` do React Hook Form). */
  error?: string | undefined;
  required?: boolean;
  disabled?: boolean;
  /** id do controle; por padrão é gerado. */
  id?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Label + descrição + erro, ligados ao controle por aria (Input, Textarea, SelectTrigger, Checkbox e Switch
 * leem o contexto sozinhos). Uso com React Hook Form:
 *
 *   <FormField label="Valor" error={errors.amount?.message}>
 *     <Input {...register('amount')} />
 *   </FormField>
 */
export function FormField({
  label,
  description,
  error,
  required = false,
  disabled = false,
  id,
  className,
  children,
}: FormFieldProps) {
  const autoId = useId();
  const controlId = id ?? `campo${autoId}`;
  const hasDescription = description !== undefined && description !== null;
  const invalid = Boolean(error);

  const value = useMemo<FormFieldContextValue>(
    () => ({
      id: controlId,
      descriptionId: hasDescription ? `${controlId}-descricao` : undefined,
      errorId: invalid ? `${controlId}-erro` : undefined,
      invalid,
      required,
      disabled,
    }),
    [controlId, hasDescription, invalid, required, disabled],
  );

  return (
    <FormFieldContext value={value}>
      <div className={cn('flex flex-col gap-2', className)} data-invalid={invalid || undefined}>
        <Label htmlFor={controlId} className={cn(disabled && 'opacity-60')}>
          {label}
          {required ? (
            <span aria-hidden className="text-brand-text ml-0.5">
              *
            </span>
          ) : null}
        </Label>
        {hasDescription ? (
          <p id={value.descriptionId} className="text-muted -mt-0.5 text-xs leading-relaxed">
            {description}
          </p>
        ) : null}
        {children}
        {invalid ? (
          <p id={value.errorId} role="alert" className="text-danger-text flex items-start gap-1.5 text-xs font-medium">
            <CircleExclamationPoint aria-hidden className="mt-px size-3.5 shrink-0" />
            {error}
          </p>
        ) : null}
      </div>
    </FormFieldContext>
  );
}
