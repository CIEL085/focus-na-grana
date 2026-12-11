import { createContext, useContext } from 'react';

export interface FormFieldContextValue {
  id: string;
  descriptionId: string | undefined;
  errorId: string | undefined;
  invalid: boolean;
  required: boolean;
  disabled: boolean;
}

export const FormFieldContext = createContext<FormFieldContextValue | null>(null);

/**
 * Props de acessibilidade que o controle dentro de um <FormField> recebe automaticamente
 * (id, aria-describedby, aria-invalid, required). Fora de um FormField devolve vazio.
 */
export function useFormFieldControl(): {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  'aria-required'?: true;
  disabled?: true;
} {
  const field = useContext(FormFieldContext);
  if (!field) return {};
  const describedBy = [field.descriptionId, field.errorId].filter(Boolean).join(' ');
  return {
    id: field.id,
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(field.invalid ? { 'aria-invalid': true as const } : {}),
    ...(field.required ? { 'aria-required': true as const } : {}),
    ...(field.disabled ? { disabled: true as const } : {}),
  };
}
