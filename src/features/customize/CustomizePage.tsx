import { Plus, Shapes, Tags } from 'lucide-react';
import { useState } from 'react';

import { Button, PageHeader, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import type { Category } from '@/types/entities';

import { CategoriesPanel } from './CategoriesPanel';
import { CategoryFormDialog } from './CategoryFormDialog';
import { TagsPanel } from './TagsPanel';

/** /personalizar (§4.9): categorias (cor, ícone, tipo, ordem, arquivo) e tags. */
export function CustomizePage() {
  const [tab, setTab] = useState('categorias');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const openCreate = () => {
    setEditing('new');
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Personalizar"
        description="Deixe o app com a sua cara: categorias com cor e ícone, na ordem que fizer sentido para você, e tags para achar tudo rapidinho."
        actions={
          tab === 'categorias' ? (
            <Button icon={<Plus />} onClick={openCreate}>
              Nova categoria
            </Button>
          ) : null
        }
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="O que personalizar" className="overflow-y-hidden">
          <TabsTrigger value="categorias">
            <Shapes aria-hidden /> Categorias
          </TabsTrigger>
          <TabsTrigger value="tags">
            <Tags aria-hidden /> Tags
          </TabsTrigger>
        </TabsList>
        <TabsContent value="categorias">
          <CategoriesPanel onCreate={openCreate} onEdit={setEditing} />
        </TabsContent>
        <TabsContent value="tags">
          <TagsPanel />
        </TabsContent>
      </Tabs>
      <CategoryFormDialog
        category={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
    </div>
  );
}
