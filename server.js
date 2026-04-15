const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};

io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    socket.on('join-room', (roomId) => {
        // Initialize room if it doesn't exist
        if (!rooms[roomId]) {
            rooms[roomId] = { users: new Set(), groupCallEnabled: true }; 
        }
        
        const room = rooms[roomId];

        // Check limits if group call is NOT enabled
        if (!room.groupCallEnabled && room.users.size >= 2) {
            socket.emit('room-full');
            return;
        }

        const isInitiator = room.users.size === 0;
        room.users.add(socket.id);
        socket.join(roomId);

        // Send back room info, including existing users to connect to
        const existingUsers = Array.from(room.users).filter(id => id !== socket.id);
        socket.emit('room-joined', { roomId, isInitiator, groupCallEnabled: room.groupCallEnabled, existingUsers });
        
        socket.to(roomId).emit('user-joined', socket.id);

        socket.on('toggle-group', (isEnabled) => {
            if (isInitiator) {
                room.groupCallEnabled = isEnabled;
                io.to(roomId).emit('group-toggled', isEnabled);
            }
        });

        socket.on('offer', (payload) => io.to(payload.target).emit('offer', payload));
        socket.on('answer', (payload) => io.to(payload.target).emit('answer', payload));
        socket.on('ice-candidate', (payload) => io.to(payload.target).emit('ice-candidate', payload));

        socket.on('disconnect', () => {
            if (!rooms[roomId]) return;
            const room = rooms[roomId];
            room.users.delete(socket.id);
            if (room.users.size === 0) {
                delete rooms[roomId]; 
            }
            socket.to(roomId).emit('user-disconnected', socket.id);
            console.log(`User disconnected: ${socket.id}`);
        });
    });
});

server.listen(PORT, () => console.log(`Server is listening on http://localhost:${PORT}`));