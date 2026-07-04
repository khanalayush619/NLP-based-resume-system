import { createContext, useContext, useState } from "react";
import socket from "../socket";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(
    JSON.parse(localStorage.getItem("user")) || null,
  );

  const login = (userData, token) => {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(userData));
    setUser(userData);

    // Notify WebSocket server about login
    socket.emit("login", userData.id);
  };

  const logout = () => {
    const currentUser = user;
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);

    // Notify WebSocket server about logout
    if (currentUser?.id) {
      socket.emit("logout", currentUser.id);
    }
  };

  return (
    <AuthContext.Provider value={{ user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
