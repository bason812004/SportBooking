import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;
let socketToken: string | null = null;

export function getSocket(accessToken: string) {
  if (socket && socketToken === accessToken) return socket;
  socket?.disconnect();
  socketToken = accessToken;
  const socketBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080/api").replace(/\/api\/?$/, "");
  // Vercel Serverless does not hold persistent WebSocket upgrades; skip connecting to avoid console spam.
  const isVercelServerless = /\.vercel\.app(?:\/|$)/i.test(socketBaseUrl);
  socket = io(socketBaseUrl, {
    auth: { token: accessToken },
    autoConnect: !isVercelServerless,
    transports: ["websocket"],
    reconnectionAttempts: isVercelServerless ? 0 : 5
  });
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  socketToken = null;
}
