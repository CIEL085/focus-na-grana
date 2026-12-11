import alert from '@/assets/mascot/fox-alert.webp';
import avatar from '@/assets/mascot/fox-avatar.webp';
import celebrate from '@/assets/mascot/fox-celebrate.webp';
import counting from '@/assets/mascot/fox-counting.webp';
import happy from '@/assets/mascot/fox-happy.webp';
import idle from '@/assets/mascot/fox-idle.webp';
import investing from '@/assets/mascot/fox-investing.webp';
import pointing from '@/assets/mascot/fox-pointing.webp';
import proud from '@/assets/mascot/fox-proud.webp';
import sad from '@/assets/mascot/fox-sad.webp';
import searching from '@/assets/mascot/fox-searching.webp';
import sleeping from '@/assets/mascot/fox-sleeping.webp';
import thinking from '@/assets/mascot/fox-thinking.webp';
import wave from '@/assets/mascot/fox-wave.webp';
import worried from '@/assets/mascot/fox-worried.webp';
import type { MascotState } from '@/types';

/**
 * Imagem de cada pose do Fox (WebP 512×512, todas no mesmo enquadramento). Fonte única para o mascote,
 * estados vazios e ilustrações: não importe os arquivos de `src/assets/mascot` direto.
 * Os PNG 1024×1024 ao lado são os originais aprovados, mantidos só como fonte.
 */
export const FOX_POSES: Record<MascotState, string> = {
  idle,
  wave,
  happy,
  celebrate,
  proud,
  thinking,
  pointing,
  worried,
  alert,
  sad,
  sleeping,
  counting,
  investing,
  searching,
  avatar,
};

/** Texto alternativo curto por pose (a imagem é decorativa quando há texto ao lado; aí use alt=""). */
export const FOX_POSE_ALT: Record<MascotState, string> = {
  idle: 'Fox, o mascote',
  wave: 'Fox acenando',
  happy: 'Fox feliz',
  celebrate: 'Fox comemorando',
  proud: 'Fox orgulhoso segurando uma moeda',
  thinking: 'Fox pensando',
  pointing: 'Fox apontando',
  worried: 'Fox preocupado',
  alert: 'Fox em alerta',
  sad: 'Fox triste',
  sleeping: 'Fox dormindo',
  counting: 'Fox contando moedas',
  investing: 'Fox regando uma planta de moedas',
  searching: 'Fox procurando com uma lupa',
  avatar: 'Rosto do Fox',
};
