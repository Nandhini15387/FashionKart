import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';

let io;

export const initializeSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    },
  });

  // Authenticate socket connections using JWT.
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;

      if (!token) {
        return next(new Error('Authentication required.'));
      }

      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET
      );

      socket.userId = decoded.id;

      if (!socket.userId) {
        return next(new Error('Invalid user token.'));
      }

      next();
    } catch (error) {
      next(new Error('Invalid or expired token.'));
    }
  });

  // Connect each user to their private room.
  io.on('connection', (socket) => {
    const userRoom = `user:${socket.userId}`;

    socket.join(userRoom);

    console.log(`User connected to Socket.IO: ${socket.userId}`);

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.userId}`);
    });
  });

  console.log('Socket.IO initialized successfully.');

  return io;
};

// Access Socket.IO from backend routes.
export const getIO = () => {
  if (!io) {
    throw new Error('Socket.IO has not been initialized.');
  }

  return io;
};