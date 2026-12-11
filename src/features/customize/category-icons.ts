/**
 * Lista curada de ícones Lucide para categorias e tags: o arquivo ÚNICO que liga o nome guardado no dado
 * (`Category.icon`) ao componente. O seletor busca pelo rótulo em português, pelas palavras-chave e pelo nome.
 */
import {
  Activity,
  Apple,
  Banknote,
  Bath,
  Beer,
  Bike,
  Bitcoin,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  Calculator,
  Camera,
  Car,
  Cat,
  ChartLine,
  ChartPie,
  CircleDot,
  Clapperboard,
  Cloud,
  Coffee,
  Coins,
  CreditCard,
  Croissant,
  Dog,
  Droplet,
  Dumbbell,
  FileText,
  Flame,
  Flower2,
  Fuel,
  Gamepad2,
  Gem,
  Gift,
  Globe,
  GraduationCap,
  HandHeart,
  Headphones,
  Heart,
  HeartPulse,
  Home,
  Hospital,
  Hotel,
  IceCreamCone,
  Key,
  Lamp,
  Landmark,
  Laptop,
  Leaf,
  Library,
  Map as MapIcon,
  Music,
  Package,
  Palette,
  PawPrint,
  Pencil,
  Percent,
  PiggyBank,
  Pill,
  Pizza,
  Plane,
  Plug,
  Popcorn,
  Receipt,
  Scissors,
  Shirt,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sofa,
  Sparkles,
  Star,
  Stethoscope,
  Tag,
  Tent,
  Ticket,
  TrainFront,
  TrendingUp,
  Trophy,
  Tv,
  Umbrella,
  Users,
  UtensilsCrossed,
  Wallet,
  Wifi,
  Wine,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface CategoryIconOption {
  /** Nome Lucide (o valor guardado no dado). */
  name: string;
  label: string;
  /** Termos extras para a busca. */
  keywords: string;
  Icon: LucideIcon;
}

const option = (name: string, Icon: LucideIcon, label: string, keywords = ''): CategoryIconOption => ({
  name,
  Icon,
  label,
  keywords,
});

export const CATEGORY_ICONS: readonly CategoryIconOption[] = [
  // casa
  option('Home', Home, 'Casa', 'moradia aluguel lar'),
  option('Building2', Building2, 'Prédio', 'condomínio apartamento'),
  option('Key', Key, 'Chave', 'aluguel imóvel'),
  option('Sofa', Sofa, 'Sofá', 'móveis decoração'),
  option('Lamp', Lamp, 'Luminária', 'decoração casa'),
  option('Wrench', Wrench, 'Ferramenta', 'manutenção conserto reforma'),
  option('Zap', Zap, 'Energia', 'luz conta elétrica'),
  option('Droplet', Droplet, 'Água', 'conta saneamento'),
  option('Flame', Flame, 'Gás', 'botijão fogo'),
  option('Wifi', Wifi, 'Internet', 'wi-fi banda larga'),
  option('Plug', Plug, 'Tomada', 'eletricidade aparelhos'),
  option('Bath', Bath, 'Banheiro', 'higiene limpeza'),
  // alimentação
  option('UtensilsCrossed', UtensilsCrossed, 'Restaurante', 'alimentação comida refeição'),
  option('ShoppingCart', ShoppingCart, 'Mercado', 'supermercado feira compras'),
  option('Apple', Apple, 'Hortifrúti', 'fruta feira saudável'),
  option('Coffee', Coffee, 'Café', 'cafeteria padaria'),
  option('Croissant', Croissant, 'Padaria', 'pão lanche'),
  option('Pizza', Pizza, 'Pizza', 'delivery lanche'),
  option('IceCreamCone', IceCreamCone, 'Sorvete', 'doce sobremesa'),
  option('Beer', Beer, 'Bar', 'cerveja bebida happy hour'),
  option('Wine', Wine, 'Vinho', 'bebida jantar'),
  // transporte
  option('Car', Car, 'Carro', 'transporte veículo'),
  option('Fuel', Fuel, 'Combustível', 'gasolina posto etanol'),
  option('Bus', Bus, 'Ônibus', 'transporte público'),
  option('TrainFront', TrainFront, 'Metrô', 'trem transporte público'),
  option('Bike', Bike, 'Bicicleta', 'bike pedal'),
  option('Plane', Plane, 'Viagem', 'avião passagem'),
  option('Hotel', Hotel, 'Hospedagem', 'hotel pousada'),
  option('Map', MapIcon, 'Passeio', 'mapa turismo'),
  option('Globe', Globe, 'Internacional', 'mundo câmbio exterior'),
  option('Tent', Tent, 'Camping', 'acampamento natureza'),
  // lazer
  option('Popcorn', Popcorn, 'Cinema', 'lazer filme'),
  option('Clapperboard', Clapperboard, 'Filmes', 'cinema streaming'),
  option('Ticket', Ticket, 'Ingressos', 'show evento'),
  option('Gamepad2', Gamepad2, 'Jogos', 'games videogame'),
  option('Music', Music, 'Música', 'show spotify'),
  option('Headphones', Headphones, 'Fones', 'música podcast'),
  option('Camera', Camera, 'Fotografia', 'câmera foto'),
  option('Palette', Palette, 'Arte', 'hobby pintura'),
  option('Dumbbell', Dumbbell, 'Academia', 'esporte treino'),
  option('Trophy', Trophy, 'Esporte', 'campeonato conquista'),
  // saúde e cuidado
  option('HeartPulse', HeartPulse, 'Saúde', 'plano médico'),
  option('Stethoscope', Stethoscope, 'Consulta', 'médico exame'),
  option('Pill', Pill, 'Farmácia', 'remédio medicamento'),
  option('Hospital', Hospital, 'Hospital', 'emergência'),
  option('Activity', Activity, 'Bem-estar', 'exercício saúde'),
  option('Scissors', Scissors, 'Beleza', 'cabelo salão barbearia'),
  option('Sparkles', Sparkles, 'Cuidados', 'beleza estética'),
  // educação e trabalho
  option('GraduationCap', GraduationCap, 'Educação', 'faculdade escola curso'),
  option('BookOpen', BookOpen, 'Livros', 'leitura estudo'),
  option('Library', Library, 'Biblioteca', 'estudo'),
  option('Pencil', Pencil, 'Material escolar', 'papelaria'),
  option('Briefcase', Briefcase, 'Trabalho', 'salário emprego'),
  option('Laptop', Laptop, 'Freela', 'computador trabalho remoto'),
  // tecnologia e assinaturas
  option('Tv', Tv, 'Streaming', 'assinatura tv'),
  option('Smartphone', Smartphone, 'Celular', 'telefone plano'),
  option('Cloud', Cloud, 'Nuvem', 'assinatura armazenamento app'),
  // compras e presentes
  option('ShoppingBag', ShoppingBag, 'Compras', 'loja shopping'),
  option('Shirt', Shirt, 'Roupas', 'vestuário moda'),
  option('Gem', Gem, 'Acessórios', 'joia luxo'),
  option('Gift', Gift, 'Presentes', 'aniversário extra'),
  option('Package', Package, 'Encomendas', 'pacote outros'),
  // família e pets
  option('Users', Users, 'Família', 'pessoas filhos'),
  option('Heart', Heart, 'Relacionamento', 'amor casal'),
  option('HandHeart', HandHeart, 'Doações', 'caridade ajuda'),
  option('Dog', Dog, 'Cachorro', 'pet animal'),
  option('Cat', Cat, 'Gato', 'pet animal'),
  option('PawPrint', PawPrint, 'Pet', 'veterinário ração animal'),
  option('Flower2', Flower2, 'Jardim', 'plantas flores'),
  option('Leaf', Leaf, 'Sustentável', 'natureza verde'),
  // dinheiro
  option('Wallet', Wallet, 'Carteira', 'dinheiro'),
  option('Banknote', Banknote, 'Dinheiro', 'espécie nota'),
  option('Coins', Coins, 'Moedas', 'troco dinheiro'),
  option('Landmark', Landmark, 'Banco', 'conta instituição'),
  option('CreditCard', CreditCard, 'Cartão', 'crédito fatura'),
  option('Receipt', Receipt, 'Contas', 'boleto recibo'),
  option('FileText', FileText, 'Impostos', 'documento imposto taxa'),
  option('Percent', Percent, 'Juros', 'taxa desconto'),
  option('Calculator', Calculator, 'Orçamento', 'cálculo planejamento'),
  option('PiggyBank', PiggyBank, 'Reserva', 'poupança cofrinho economia'),
  option('TrendingUp', TrendingUp, 'Investimentos', 'rendimento aplicação'),
  option('ChartLine', ChartLine, 'Rendimentos', 'gráfico evolução'),
  option('ChartPie', ChartPie, 'Carteira de ativos', 'gráfico distribuição'),
  option('Bitcoin', Bitcoin, 'Cripto', 'criptomoeda'),
  option('ShieldCheck', ShieldCheck, 'Seguro', 'proteção previdência'),
  option('Umbrella', Umbrella, 'Imprevistos', 'emergência proteção'),
  // genéricos
  option('Star', Star, 'Favorito', 'especial'),
  option('Tag', Tag, 'Etiqueta', 'tag outros'),
  option('CircleDot', CircleDot, 'Outros', 'genérico ponto'),
];

const BY_NAME = new Map(CATEGORY_ICONS.map((o) => [o.name, o]));

/** Componente do ícone guardado no dado; nome desconhecido cai no ponto genérico. */
export function iconFor(name: string): LucideIcon {
  return BY_NAME.get(name)?.Icon ?? CircleDot;
}

export function iconLabel(name: string): string {
  return BY_NAME.get(name)?.label ?? 'Outros';
}

/** Minúsculas e sem acento, para a busca casar "saude" com "Saúde". */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** Filtra por rótulo, palavras-chave ou nome Lucide. Todas as palavras da busca precisam casar. */
export function searchIcons(query: string, icons: readonly CategoryIconOption[] = CATEGORY_ICONS) {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return icons;
  return icons.filter((o) => {
    const haystack = foldText(`${o.label} ${o.keywords} ${o.name}`);
    return words.every((w) => haystack.includes(w));
  });
}
