import { useState } from 'react';
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  SegmentedControl,
  Textarea,
  toast,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { ValidationError } from '@/services/errors';
import { useCreateCategory, useUpdateCategory } from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import type { Category } from '@/types/entities';

import { CategoryPreview } from './CategoryVisuals';
import { ColorPicker } from './ColorPicker';
import { SUGGESTED_COLORS } from './color';
import {
  categoryToFormValues,
  KIND_LABEL,
  KIND_OPTIONS,
  messageOf,
  validateCategoryForm,
  type CategoryFormValues,
} from './customize-view';
import { ErrorBox } from './ErrorBox';
import { IconPicker } from './IconPicker';

const resolver: Resolver<CategoryFormValues> = (values) => {
  const result = validateCategoryForm(values);
  if (result.ok) return { values, errors: {} };
  const errors = Object.fromEntries(
    Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
  ) as FieldErrors<CategoryFormValues>;
  return { values: {}, errors };
};

const EMPTY: CategoryFormValues = {
  name: '',
  kind: 'expense',
  color: SUGGESTED_COLORS[0],
  icon: 'Tag',
  description: '',
};

/** Cadastro/edição de categoria com prévia ao vivo. `category` nulo = fechado; `'new'` = cadastro. */
export function CategoryFormDialog({
  category,
  onOpenChange,
}: {
  category: Category | 'new' | null;
  onOpenChange: (open: boolean) => void;
}) {
  const editing = category !== null && category !== 'new' ? category : undefined;
  return (
    <Dialog open={category !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="lg" className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${editing.name}` : 'Nova categoria'}</DialogTitle>
          <DialogDescription>Nome, tipo, cor e ícone. A prévia mostra como ela vai aparecer no app.</DialogDescription>
        </DialogHeader>
        {category !== null ? (
          <CategoryForm
            key={editing?.id ?? 'new'}
            category={editing}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function CategoryForm({ category, onSaved }: { category: Category | undefined; onSaved: () => void }) {
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const { reactTo } = useMascot();
  const [formError, setFormError] = useState<string | null>(null);
  const defaults = category ? categoryToFormValues(category) : EMPTY;
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CategoryFormValues>({ defaultValues: defaults, resolver });
  const [name, kind, color, icon] = useWatch({ control, name: ['name', 'kind', 'color', 'icon'] });

  async function onSubmit(form: CategoryFormValues) {
    const result = validateCategoryForm(form);
    if (!result.ok) return;
    setFormError(null);
    try {
      if (category) await update.mutateAsync({ id: category.id, patch: result.input });
      else {
        await create.mutateAsync(result.input);
        reactTo('happy', `Categoria ${result.input.name} criada! Agora seus lançamentos ficam ainda mais organizados.`);
      }
      toast({
        tone: 'success',
        title: category ? 'Categoria atualizada' : 'Categoria criada!',
        description: result.input.name,
      });
      onSaved();
    } catch (error) {
      if (error instanceof ValidationError) {
        for (const issue of error.issues) {
          if (issue.path in defaults) setError(issue.path as keyof CategoryFormValues, { message: issue.message });
          else setFormError(issue.message);
        }
      } else setFormError(messageOf(error));
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      className="grid gap-5 md:grid-cols-[minmax(0,1fr)_18rem]"
    >
      <div className="grid min-w-0 gap-4">
        <FormField label="Nome" required error={errors.name?.message}>
          <Input autoComplete="off" placeholder="Ex.: Pets" maxLength={40} {...register('name')} />
        </FormField>
        <Controller
          control={control}
          name="kind"
          render={({ field }) => (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium" aria-hidden>
                Tipo
              </span>
              <SegmentedControl
                label="Tipo"
                options={KIND_OPTIONS}
                value={field.value}
                onValueChange={field.onChange}
                className="self-start"
              />
            </div>
          )}
        />
        <Controller
          control={control}
          name="color"
          render={({ field }) => <ColorPicker name="categoria-cor" value={field.value} onChange={field.onChange} />}
        />
        {errors.color?.message ? <p className="text-danger-text -mt-2 text-xs">{errors.color.message}</p> : null}
        <Controller
          control={control}
          name="icon"
          render={({ field }) => <IconPicker name="categoria-icone" value={field.value} onChange={field.onChange} />}
        />
        <FormField
          label="Descrição"
          description="Opcional. Ajuda a lembrar o que entra aqui."
          error={errors.description?.message}
        >
          <Textarea
            rows={2}
            maxLength={200}
            placeholder="Ex.: Ração, veterinário e banho"
            {...register('description')}
          />
        </FormField>
      </div>
      <div className="min-w-0 md:sticky md:top-0 md:self-start">
        <CategoryPreview name={name} color={color} icon={icon} kindLabel={KIND_LABEL[kind]} />
      </div>
      <div className="md:col-span-2">
        <ErrorBox message={formError} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancelar</Button>
          </DialogClose>
          <Button type="submit" loading={create.isPending || update.isPending}>
            {category ? 'Salvar alterações' : 'Criar categoria'}
          </Button>
        </DialogFooter>
      </div>
    </form>
  );
}
