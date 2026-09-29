import { createContext, useContext, useEffect, useState } from "react";
import { readSession, saveSession, validCart } from "../lib/storage";

export const CartContext = createContext(null);
function readCart() {
  return validCart(readSession("kiosk-cart", []));
}
export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState(readCart);
  const [diningOption, setDiningOption] = useState(() =>
    readSession("kiosk-dining", "Dine In") === "Take Out"
      ? "Take Out"
      : "Dine In",
  );
  useEffect(() => {
    saveSession("kiosk-cart", cartItems);
  }, [cartItems]);
  useEffect(() => {
    saveSession("kiosk-dining", diningOption);
  }, [diningOption]);
  const addToCart = (product) =>
    setCartItems((items) => {
      const existing = items.find((item) => item.id === product.id);
      if (existing)
        return items.map((item) =>
          item.id === product.id
            ? { ...product, quantity: Math.min(99, item.quantity + 1) }
            : item,
        );
      return [...items, { ...product, quantity: 1 }];
    });
  const setQuantity = (id, quantity) =>
    setCartItems((items) =>
      quantity <= 0
        ? items.filter((item) => item.id !== id)
        : items.map((item) =>
            item.id === id
              ? { ...item, quantity: Math.min(99, quantity) }
              : item,
          ),
    );
  const clearCart = () => {
    setCartItems([]);
    setDiningOption("Dine In");
    saveSession("kiosk-cart", []);
  };
  const total = cartItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  return (
    <CartContext.Provider
      value={{
        cartItems,
        setCartItems,
        addToCart,
        setQuantity,
        clearCart,
        diningOption,
        setDiningOption,
        total,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
export const useCart = () => useContext(CartContext);
