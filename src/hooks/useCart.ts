import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
  createElement,
} from 'react';
import type { CartItem, CartState, ModifierOption, Product } from '../types/catalog';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function computeItemPrice(item: CartItem): number {
  const modifierDelta = item.modifier_options.reduce((sum, m) => sum + m.price_delta, 0);
  return (item.unit_price_mxn + modifierDelta) * item.quantity;
}

function computeCartTotals(items: CartItem[]): { total_mxn: number; item_count: number } {
  return {
    total_mxn: items.reduce((sum, item) => sum + computeItemPrice(item), 0),
    item_count: items.reduce((sum, item) => sum + item.quantity, 0),
  };
}

/** Stable key for a cart item: productId + sorted modifier option ids */
export function cartItemKey(productId: string, modifierOptions: Array<{ id: string }>): string {
  const modKey = modifierOptions
    .map((m) => m.id)
    .sort()
    .join(',');
  return `${productId}|${modKey}`;
}

// ---------------------------------------------------------------------------
// State & Actions
// ---------------------------------------------------------------------------

type CartAction =
  | {
      type: 'ADD_ITEM';
      payload: CartItem;
    }
  | {
      type: 'REMOVE_ITEM';
      payload: { productId: string; modifierKey: string };
    }
  | {
      type: 'UPDATE_QUANTITY';
      payload: { index: number; qty: number };
    }
  | {
      type: 'UPDATE_NOTES';
      payload: { index: number; notes: string };
    }
  | {
      type: 'CLEAR_CART';
    }
  | {
      type: 'HYDRATE';
      payload: CartItem[];
    };

function cartReducer(state: CartItem[], action: CartAction): CartItem[] {
  switch (action.type) {
    case 'HYDRATE':
      return action.payload;

    case 'ADD_ITEM': {
      const incoming = action.payload;
      const key = cartItemKey(incoming.product_id, incoming.modifier_options);
      const existingIndex = state.findIndex(
        (item) => cartItemKey(item.product_id, item.modifier_options) === key
      );
      if (existingIndex >= 0) {
        return state.map((item, i) =>
          i === existingIndex
            ? { ...item, quantity: item.quantity + incoming.quantity }
            : item
        );
      }
      return [...state, incoming];
    }

    case 'REMOVE_ITEM': {
      const { productId, modifierKey } = action.payload;
      return state.filter(
        (item) => cartItemKey(item.product_id, item.modifier_options) !== `${productId}|${modifierKey}`
      );
    }

    case 'UPDATE_QUANTITY':
      return state.map((item, i) =>
        i === action.payload.index
          ? { ...item, quantity: Math.max(1, Math.min(99, action.payload.qty)) }
          : item
      );

    case 'UPDATE_NOTES':
      return state.map((item, i) =>
        i === action.payload.index ? { ...item, notes: action.payload.notes } : item
      );

    case 'CLEAR_CART':
      return [];

    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

interface CartContextValue {
  cartState: CartState;
  addItem: (
    product: Product,
    selectedModifiers: ModifierOption[],
    quantity: number,
    notes?: string
  ) => void;
  removeItem: (productId: string, modifierKey: string) => void;
  updateQuantity: (index: number, qty: number) => void;
  updateNotes: (index: number, notes: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

interface CartProviderProps {
  slug: string;
  children: ReactNode;
}

export function CartProvider({ slug, children }: CartProviderProps): JSX.Element {
  const storageKey = `tapatio-cart-${slug}`;

  const [items, dispatch] = useReducer(cartReducer, []);

  // Hydrate from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored) as CartItem[];
        if (Array.isArray(parsed)) {
          dispatch({ type: 'HYDRATE', payload: parsed });
        }
      }
    } catch (err) {
      console.error('[CartProvider] Failed to hydrate cart from localStorage', { storageKey, err });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  // Persist to localStorage on every change
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch (err) {
      console.error('[CartProvider] Failed to persist cart to localStorage', { storageKey, err });
    }
  }, [items, storageKey]);

  const cartState = useMemo<CartState>((): CartState => {
    const { total_mxn, item_count } = computeCartTotals(items);
    return { items, total_mxn, item_count };
  }, [items]);

  const addItem = useCallback(
    (product: Product, selectedModifiers: ModifierOption[], quantity: number, notes?: string) => {
      const item: CartItem = {
        product_id: product.id,
        product_name: product.name,
        quantity: Math.max(1, Math.min(99, quantity)),
        unit_price_mxn: product.base_price,
        modifier_options: selectedModifiers.map((m) => ({
          id: m.id,
          name: m.name,
          price_delta: m.price_delta,
        })),
        notes: notes ?? '',
      };
      dispatch({ type: 'ADD_ITEM', payload: item });
    },
    []
  );

  const removeItem = useCallback((productId: string, modifierKey: string) => {
    dispatch({ type: 'REMOVE_ITEM', payload: { productId, modifierKey } });
  }, []);

  const updateQuantity = useCallback((index: number, qty: number) => {
    dispatch({ type: 'UPDATE_QUANTITY', payload: { index, qty } });
  }, []);

  const updateNotes = useCallback((index: number, notes: string) => {
    dispatch({ type: 'UPDATE_NOTES', payload: { index, notes } });
  }, []);

  const clearCart = useCallback(() => {
    dispatch({ type: 'CLEAR_CART' });
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({ cartState, addItem, removeItem, updateQuantity, updateNotes, clearCart }),
    [cartState, addItem, removeItem, updateQuantity, updateNotes, clearCart]
  );

  return createElement(CartContext.Provider, { value }, children);
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
}

// ---------------------------------------------------------------------------
// Utility: compute item-level total (exported for display use)
// ---------------------------------------------------------------------------
export function getItemTotal(item: CartItem): number {
  return computeItemPrice(item);
}
