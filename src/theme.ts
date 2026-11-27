export const colors = {
  brand: '#0F9D7A',
  brandDark: '#0B7A5F',
  brandSoft: '#E3F5EF',
  owed: '#0F9D7A', // they owe you
  owe: '#E2622B', // you owe
  oweSoft: '#FDEDE5',
  ink: '#16211E',
  sub: '#5E6B67',
  faint: '#98A39F',
  line: '#E6EAE8',
  bg: '#F6F8F7',
  card: '#FFFFFF',
  danger: '#C8372D',
};

export const radius = { sm: 8, md: 12, lg: 18, pill: 999 };
export const space = (n: number) => n * 4;

const avatarPalette = ['#0F9D7A', '#3B6FD8', '#E2622B', '#8E5BD0', '#D3437A', '#2F8F9D', '#B7791F', '#4A7C3A'];
export function avatarColor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return avatarPalette[h % avatarPalette.length];
}

export const CATEGORIES: { key: string; label: string; icon: string }[] = [
  { key: 'general', label: 'General', icon: 'receipt-outline' },
  { key: 'food', label: 'Food & drink', icon: 'restaurant-outline' },
  { key: 'groceries', label: 'Groceries', icon: 'cart-outline' },
  { key: 'rent', label: 'Rent', icon: 'home-outline' },
  { key: 'utilities', label: 'Utilities', icon: 'flash-outline' },
  { key: 'transport', label: 'Transport', icon: 'car-outline' },
  { key: 'travel', label: 'Travel', icon: 'airplane-outline' },
  { key: 'fun', label: 'Entertainment', icon: 'film-outline' },
  { key: 'shopping', label: 'Shopping', icon: 'bag-outline' },
  { key: 'gifts', label: 'Gifts', icon: 'gift-outline' },
];

export const GROUP_KINDS = [
  { key: 'trip', label: 'Trip', icon: 'airplane-outline' },
  { key: 'home', label: 'Home', icon: 'home-outline' },
  { key: 'couple', label: 'Couple', icon: 'heart-outline' },
  { key: 'other', label: 'Other', icon: 'people-outline' },
] as const;
