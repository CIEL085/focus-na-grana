import { Link } from 'react-router';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import { Button, Card, EmptyState } from '@/components/ui';

/** Rota '*': endereço que não existe, com caminho de volta. */
export function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        illustration={<img src={FOX_POSES.thinking} alt="" className="w-32" />}
        title="Página não encontrada"
        description="Esse endereço não existe."
        action={
          <Button asChild>
            <Link to="/">Voltar ao Dashboard</Link>
          </Button>
        }
      />
    </Card>
  );
}
