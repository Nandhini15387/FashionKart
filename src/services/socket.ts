import type { Socket } from 'socket.io-client';
import { io } from 'socket.io-client';

import { API_URL, getToken } from './api';

let activitySocket: Socket | null = null;

// Connect to the FashionKart Socket.IO server.
export const connectActivitySocket = async (): Promise<Socket | null> => {
  try {
    const token = await getToken();

    // Socket connection requires login.
    if (!token) {
      return null;
    }

    // Reuse an existing connection.
    if (activitySocket) {
      return activitySocket;
    }

    // Remove /api from the API URL.
    const SERVER_URL = API_URL.replace(/\/api\/?$/, '');

    activitySocket = io(SERVER_URL, {
      transports: ['websocket'],
      auth: {
        token,
      },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });

    activitySocket.on('connect', () => {
      console.log('FashionKart Socket Connected:', activitySocket?.id);
    });

    activitySocket.on('connect_error', (error) => {
      console.log('Socket Connection Error:', error.message);
    });

    activitySocket.on('disconnect', (reason) => {
      console.log('FashionKart Socket Disconnected:', reason);
    });

    return activitySocket;

  } catch (error) {
    console.log('Socket Setup Error:', error);
    return null;
  }
};

// Get the existing socket connection.
export const getActivitySocket = () => {
  return activitySocket;
};

// Disconnect the socket.
export const disconnectActivitySocket = () => {
  if (activitySocket) {
    activitySocket.disconnect();
    activitySocket = null;
  }
};