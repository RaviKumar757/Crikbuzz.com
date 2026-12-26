
import { io } from "socket.io-client";

const SOCKET_URL = (
    import.meta.env.VITE_SOCKET_URL ||
    "https://backendcirct-6.onrender.com"
).replace(/\/+$/, "");

export const socket = io(SOCKET_URL, {
    autoConnect: false,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000
});
