const { Server } = require("socket.io");

let io;
const activeUsers = new Map();

function initializeSocket(server) {
  io = new Server(server, {
    cors: {
      origin: ["http://localhost:5173", "http://localhost:3000"],
      methods: ["GET", "POST"],
    },
  });

  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("login", (userId) => {
      if (userId) {
        activeUsers.set(userId.toString(), socket.id);
        console.log(`User ${userId} logged in. Socket: ${socket.id}`);
      }
    });

    socket.on("logout", (userId) => {
      if (userId) {
        activeUsers.delete(userId.toString());
        console.log(`User ${userId} logged out.`);
      }
    });

    socket.on("disconnect", () => {
      // Remove user from active users
      for (const [userId, socketId] of activeUsers.entries()) {
        if (socketId === socket.id) {
          activeUsers.delete(userId);
          console.log(`User ${userId} disconnected.`);
          break;
        }
      }
    });
  });

  return io;
}

function getIO() {
  if (!io) {
    throw new Error("Socket.io not initialized. Call initializeSocket first.");
  }
  return io;
}

function getActiveUsers() {
  return activeUsers;
}

module.exports = { initializeSocket, getIO, getActiveUsers };
