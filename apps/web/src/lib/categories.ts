/**
 * Expense categories: an emoji tile on every expense row. Guessed from the description while you
 * type (like other split apps do), and changeable in the editor. Stored as the expense's `category`.
 */
export interface Category {
  id: string;
  label: string;
  emoji: string;
  /** Tile colour, from the palette. */
  bg: string;
  words: string[];
}

export const CATEGORIES: Category[] = [
  { id: 'food', label: 'Food', emoji: '🍛', bg: 'bg-main', words: ['dinner', 'lunch', 'breakfast', 'brunch', 'food', 'restaurant', 'cafe', 'café', 'snack', 'pizza', 'biryani', 'dosa', 'thali', 'dhaba', 'meal', 'zomato', 'swiggy', 'dessert', 'ice cream', 'chai', 'coffee', 'tea', 'maggi'] },
  { id: 'drinks', label: 'Drinks', emoji: '🍻', bg: 'bg-main', words: ['beer', 'drinks', 'bar', 'pub', 'wine', 'whisky', 'cocktail', 'shots', 'feni'] },
  { id: 'travel', label: 'Travel', emoji: '🚕', bg: 'bg-info', words: ['cab', 'taxi', 'uber', 'ola', 'auto', 'bus', 'train', 'flight', 'metro', 'scooter', 'bike', 'rental', 'ferry', 'toll', 'parking', 'rapido', 'ticket'] },
  { id: 'fuel', label: 'Fuel', emoji: '⛽', bg: 'bg-info', words: ['fuel', 'petrol', 'diesel', 'gas', 'cng'] },
  { id: 'stay', label: 'Stay', emoji: '🏨', bg: 'bg-accent', words: ['hotel', 'hostel', 'stay', 'airbnb', 'room', 'villa', 'resort', 'homestay', 'oyo'] },
  { id: 'groceries', label: 'Groceries', emoji: '🛒', bg: 'bg-owed', words: ['grocery', 'groceries', 'blinkit', 'zepto', 'bigbasket', 'vegetables', 'milk', 'kirana', 'dmart', 'instamart'] },
  { id: 'fun', label: 'Fun', emoji: '🎉', bg: 'bg-owe', words: ['movie', 'cinema', 'party', 'game', 'club', 'concert', 'show', 'entry', 'tour', 'activity', 'parasailing', 'trek', 'museum'] },
  { id: 'shopping', label: 'Shopping', emoji: '🛍️', bg: 'bg-owe', words: ['shopping', 'clothes', 'gift', 'amazon', 'flipkart', 'myntra', 'souvenir'] },
  { id: 'home', label: 'Rent & bills', emoji: '🏠', bg: 'bg-accent', words: ['rent', 'electricity', 'wifi', 'internet', 'water', 'maid', 'cook', 'maintenance', 'bill', 'recharge', 'cylinder', 'netflix', 'spotify'] },
  { id: 'general', label: 'Other', emoji: '🧾', bg: 'bg-settled', words: [] },
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export const categoryOf = (id: string | undefined): Category => BY_ID.get(id ?? '') ?? BY_ID.get('general')!;

/** Best guess from a description, or 'general'. Whole words only, so "barber" isn't a bar. */
export function guessCategory(description: string): string {
  const text = ` ${description.toLowerCase().replace(/[^a-z0-9é ]+/g, ' ')} `;
  for (const c of CATEGORIES) {
    if (c.words.some((w) => text.includes(` ${w} `) || text.includes(` ${w}s `))) return c.id;
  }
  return 'general';
}
