import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { API_URL, getToken } from '../services/api';

export type CartItem = {
  id: string;
  name: string;
  brand: string;
  price: number;
  image: string;
  size: string;
  color: string;
  quantity: number;
};

type CartContextType = {
  cart: CartItem[];
  savedForLater: CartItem[];
  addToCart: (product: Omit<CartItem, 'quantity'>) => void;
  removeFromCart: (id: string, size: string, color?: string) => void;
  updateQuantity: (
    id: string,
    size: string,
    quantity: number,
    color?: string
  ) => void;
  saveForLater: (id: string, size: string, color?: string) => void;
  moveToCart: (id: string, size: string, color?: string) => void;
  removeSavedItem: (id: string, size: string, color?: string) => void;
  refreshCart: () => Promise<void>;
  cartCount: number;
};

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'fashionkart_cart';
const SAVED_STORAGE_KEY = 'fashionkart_saved_for_later';

const sameVariant = (
  item: CartItem,
  id: string,
  size: string,
  color = ''
) =>
  item.id === id &&
  item.size === size &&
  (item.color || '') === color;

export function CartProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [savedForLater, setSavedForLater] = useState<CartItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  const formatCartItems = (items: any[]): CartItem[] => {
    return items
      .filter((item) => item.product)
      .map((item) => ({
        id: item.product._id,
        name: item.product.name,
        brand: item.product.brand,
        price: item.product.price,
        image: item.product.image,
        size: item.size,
        color: item.color || '',
        quantity: item.quantity,
      }));
  };

  // Refresh cart from MongoDB or local storage.
  const refreshCart = async () => {
    try {
      const token = await getToken();

      if (!token) {
        const [savedCart, savedItems] = await Promise.all([
          AsyncStorage.getItem(CART_STORAGE_KEY),
          AsyncStorage.getItem(SAVED_STORAGE_KEY),
        ]);

        setCart(savedCart ? JSON.parse(savedCart) : []);
        setSavedForLater(savedItems ? JSON.parse(savedItems) : []);

        return;
      }

      const response = await fetch(`${API_URL}/api/cart`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load cart.');
      }

      const formattedCart = formatCartItems(data.items || []);
      const formattedSaved = formatCartItems(data.savedForLater || []);

      setCart(formattedCart);
      setSavedForLater(formattedSaved);

      await Promise.all([
        AsyncStorage.setItem(
          CART_STORAGE_KEY,
          JSON.stringify(formattedCart)
        ),
        AsyncStorage.setItem(
          SAVED_STORAGE_KEY,
          JSON.stringify(formattedSaved)
        ),
      ]);

      console.log('Cart loaded from MongoDB successfully!');
    } catch (error) {
      console.log('Cart loading error:', error);
    }
  };

  // Load cart when app starts.
  useEffect(() => {
    const initializeCart = async () => {
      try {
        await refreshCart();
      } finally {
        setIsLoaded(true);
      }
    };

    initializeCart();
  }, []);

  // Save both lists locally.
  useEffect(() => {
    if (!isLoaded) return;

    AsyncStorage.multiSet([
      [CART_STORAGE_KEY, JSON.stringify(cart)],
      [SAVED_STORAGE_KEY, JSON.stringify(savedForLater)],
    ]).catch((error) => {
      console.log('Local cart saving error:', error);
    });
  }, [cart, savedForLater, isLoaded]);

  // Add product to cart.
  const addToCart = (product: Omit<CartItem, 'quantity'>) => {
    const normalizedProduct = {
      ...product,
      color: product.color || '',
    };

    setCart((previousCart) => {
      const existingItem = previousCart.find((item) =>
        sameVariant(
          item,
          normalizedProduct.id,
          normalizedProduct.size,
          normalizedProduct.color
        )
      );

      if (existingItem) {
        return previousCart.map((item) =>
          sameVariant(
            item,
            normalizedProduct.id,
            normalizedProduct.size,
            normalizedProduct.color
          )
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [...previousCart, { ...normalizedProduct, quantity: 1 }];
    });

    const sync = async () => {
      try {
        const token = await getToken();
        if (!token) return;

        const response = await fetch(`${API_URL}/api/cart/add`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            productId: product.id,
            size: product.size,
            color: product.color || '',
            quantity: 1,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || 'Unable to add product.');
        }

        await refreshCart();
      } catch (error) {
        console.log('Cart add error:', error);
        await refreshCart();
      }
    };

    sync();
  };

  // Remove product from cart.
  const removeFromCart = (
    id: string,
    size: string,
    color = ''
  ) => {
    setCart((previousCart) =>
      previousCart.filter(
        (item) => !sameVariant(item, id, size, color)
      )
    );

    const sync = async () => {
      try {
        const token = await getToken();
        if (!token) return;

        const response = await fetch(`${API_URL}/api/cart/remove`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            productId: id,
            size,
            color,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || 'Unable to remove product.');
        }

        await refreshCart();
      } catch (error) {
        console.log('Cart remove error:', error);
        await refreshCart();
      }
    };

    sync();
  };

  // Update product quantity.
  const updateQuantity = (
    id: string,
    size: string,
    quantity: number,
    color = ''
  ) => {
    if (quantity < 1) return;

    setCart((previousCart) =>
      previousCart.map((item) =>
        sameVariant(item, id, size, color)
          ? { ...item, quantity }
          : item
      )
    );

    const sync = async () => {
      try {
        const token = await getToken();
        if (!token) return;

        const response = await fetch(`${API_URL}/api/cart/update`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            productId: id,
            size,
            color,
            quantity,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || 'Unable to update quantity.');
        }

        await refreshCart();
      } catch (error) {
        console.log('Cart update error:', error);
        await refreshCart();
      }
    };

    sync();
  };

  // Move product from cart to Save for Later.
  const saveForLater = (
    id: string,
    size: string,
    color = ''
  ) => {
    const sync = async () => {
      try {
        const token = await getToken();

        if (token) {
          const response = await fetch(
            `${API_URL}/api/cart/save-for-later`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                productId: id,
                size,
                color,
              }),
            }
          );

          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.message || 'Unable to save product.');
          }

          await refreshCart();
          return;
        }

        setCart((previousCart) => {
          const item = previousCart.find((entry) =>
            sameVariant(entry, id, size, color)
          );

          if (!item) return previousCart;

          setSavedForLater((previousSaved) => {
            const existing = previousSaved.find((entry) =>
              sameVariant(entry, id, size, color)
            );

            if (existing) {
              return previousSaved.map((entry) =>
                sameVariant(entry, id, size, color)
                  ? { ...entry, quantity: entry.quantity + item.quantity }
                  : entry
              );
            }

            return [...previousSaved, item];
          });

          return previousCart.filter(
            (entry) => !sameVariant(entry, id, size, color)
          );
        });
      } catch (error) {
        console.log('Save for later error:', error);
        await refreshCart();
      }
    };

    sync();
  };

  // Move product from Save for Later back to cart.
  const moveToCart = (
    id: string,
    size: string,
    color = ''
  ) => {
    const sync = async () => {
      try {
        const token = await getToken();

        if (token) {
          const response = await fetch(
            `${API_URL}/api/cart/move-to-cart`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                productId: id,
                size,
                color,
              }),
            }
          );

          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.message || 'Unable to move product.');
          }

          await refreshCart();
          return;
        }

        setSavedForLater((previousSaved) => {
          const item = previousSaved.find((entry) =>
            sameVariant(entry, id, size, color)
          );

          if (!item) return previousSaved;

          setCart((previousCart) => {
            const existing = previousCart.find((entry) =>
              sameVariant(entry, id, size, color)
            );

            if (existing) {
              return previousCart.map((entry) =>
                sameVariant(entry, id, size, color)
                  ? { ...entry, quantity: entry.quantity + item.quantity }
                  : entry
              );
            }

            return [...previousCart, item];
          });

          return previousSaved.filter(
            (entry) => !sameVariant(entry, id, size, color)
          );
        });
      } catch (error) {
        console.log('Move to cart error:', error);
        await refreshCart();
      }
    };

    sync();
  };

  // Remove product from Save for Later.
  const removeSavedItem = (
    id: string,
    size: string,
    color = ''
  ) => {
    const sync = async () => {
      try {
        const token = await getToken();

        if (token) {
          const response = await fetch(
            `${API_URL}/api/cart/saved/remove`,
            {
              method: 'DELETE',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                productId: id,
                size,
                color,
              }),
            }
          );

          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.message || 'Unable to remove saved product.');
          }

          await refreshCart();
          return;
        }

        setSavedForLater((previousSaved) =>
          previousSaved.filter(
            (item) => !sameVariant(item, id, size, color)
          )
        );
      } catch (error) {
        console.log('Remove saved product error:', error);
        await refreshCart();
      }
    };

    sync();
  };

  const cartCount = cart.reduce(
    (total, item) => total + item.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        savedForLater,
        addToCart,
        removeFromCart,
        updateQuantity,
        saveForLater,
        moveToCart,
        removeSavedItem,
        refreshCart,
        cartCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error('useCart must be used inside CartProvider');
  }

  return context;
}