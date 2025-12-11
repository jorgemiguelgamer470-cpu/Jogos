const express = require('express');
const app = express();
const http = require('http');
const server = http.createServer(app);
const { Server } = require("socket.io");
const io = new Server(server);
const path = require('path');

app.use(express.static(__dirname));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Game Constants
const GRID_SIZE = 20;
const TILE_COUNT = 30; // 600 / 20

// Helpers
const createFood = () => {
    let type = 'normal';
    const rand = Math.random();
    if (rand < 0.1) type = 'special'; // Poison
    else if (rand < 0.2) type = 'speed'; // Speed
    return {
        x: Math.floor(Math.random() * TILE_COUNT),
        y: Math.floor(Math.random() * TILE_COUNT),
        type: type
    };
};

class Room {
    constructor(id) {
        this.id = id;
        this.players = {}; // { socketId: { ... } }
        this.foods = [createFood(), createFood()];
        this.gameInterval = null;
        this.status = 'waiting'; // waiting, playing
    }

    addPlayer(socketId) {
        if (Object.keys(this.players).length >= 2) return false;

        // Determine Slot
        let isP1 = false;
        const currentIds = Object.keys(this.players);
        const p1Exists = currentIds.some(id => this.players[id].isP1);
        
        if (!p1Exists) isP1 = true;

        this.players[socketId] = {
            id: socketId,
            isP1: isP1,
            snake: isP1 ? [{x: 10, y: 10}, {x: 9, y: 10}, {x: 8, y: 10}] : [{x: 20, y: 10}, {x: 21, y: 10}, {x: 22, y: 10}],
            dx: isP1 ? 1 : -1,
            dy: 0,
            color: isP1 ? '#00d4ff' : '#ff3333',
            ready: true
        };
        return true;
    }

    removePlayer(socketId) {
        delete this.players[socketId];
        if (Object.keys(this.players).length === 0) {
            this.stopGame();
            return true; // Room empty
        }
        return false;
    }

    startGame() {
        if (this.gameInterval) clearInterval(this.gameInterval);
        this.status = 'playing';
        this.gameInterval = setInterval(() => {
            this.update();
            io.to(this.id).emit('gameState', { players: this.players, foods: this.foods });
        }, 1000 / 15);
    }

    stopGame() {
        if (this.gameInterval) clearInterval(this.gameInterval);
        this.status = 'waiting';
    }

    update() {
        for (let id in this.players) {
            let p = this.players[id];
            
            // Move Snake
            const head = { x: p.snake[0].x + p.dx, y: p.snake[0].y + p.dy };
            
            // Wall Collision (Wrap)
            if (head.x < 0) head.x = TILE_COUNT - 1;
            if (head.x >= TILE_COUNT) head.x = 0;
            if (head.y < 0) head.y = TILE_COUNT - 1;
            if (head.y >= TILE_COUNT) head.y = 0;

            p.snake.unshift(head);
            
            // Check Collision with Self
            for (let i = 1; i < p.snake.length; i++) {
                if (head.x === p.snake[i].x && head.y === p.snake[i].y) {
                    this.stopGame();
                    io.to(this.id).emit('gameOver', { winner: id === Object.keys(this.players)[0] ? Object.keys(this.players)[1] : Object.keys(this.players)[0] });
                    return;
                }
            }

            // Check Collision with Other Player
            const otherPlayerId = Object.keys(this.players).find(pid => pid !== id);
            if (otherPlayerId) {
                const otherPlayer = this.players[otherPlayerId];
                for (let part of otherPlayer.snake) {
                    if (head.x === part.x && head.y === part.y) {
                         this.stopGame();
                         io.to(this.id).emit('gameOver', { winner: otherPlayerId }); // The other player wins if I hit them
                         return;
                    }
                }
            }
            
            // Check Food
            let ate = false;
            for (let i = 0; i < this.foods.length; i++) {
                if (head.x === this.foods[i].x && head.y === this.foods[i].y) {
                    ate = true;
                    this.foods.splice(i, 1);
                    this.foods.push(createFood());
                    break;
                }
            }

            if (!ate) {
                p.snake.pop();
            }
        }
    }
}

const rooms = {};

io.on('connection', (socket) => {
    console.log('User connected:', socket.id);
    let currentRoomId = null;

    // Send available rooms
    socket.emit('roomList', getRoomList());

    socket.on('createRoom', () => {
        const roomId = 'room_' + socket.id.substr(0, 4);
        if (rooms[roomId]) return; // Should not happen often

        const room = new Room(roomId);
        rooms[roomId] = room;
        joinRoom(socket, roomId);
    });

    socket.on('joinRoom', (roomId) => {
        joinRoom(socket, roomId);
    });

    socket.on('startGame', () => {
        if (currentRoomId && rooms[currentRoomId]) {
            rooms[currentRoomId].startGame();
            io.to(currentRoomId).emit('gameStarted');
        }
    });

    socket.on('refreshRooms', () => {
        socket.emit('roomList', getRoomList());
    });

    socket.on('disconnect', () => {
        if (currentRoomId && rooms[currentRoomId]) {
            const isEmpty = rooms[currentRoomId].removePlayer(socket.id);
            if (isEmpty) {
                delete rooms[currentRoomId];
            } else {
                io.to(currentRoomId).emit('playerLeft', rooms[currentRoomId].players);
            }
            io.emit('roomList', getRoomList()); // Update all clients
        }
    });

    socket.on('keydown', (key) => {
        if (!currentRoomId || !rooms[currentRoomId]) return;
        const player = rooms[currentRoomId].players[socket.id];
        if (!player) return;

        const goingUp = player.dy === -1;
        const goingDown = player.dy === 1;
        const goingRight = player.dx === 1;
        const goingLeft = player.dx === -1;

        switch(key) {
            case 'ArrowUp':
            case 'w': if (!goingDown) { player.dx = 0; player.dy = -1; } break;
            case 'ArrowDown':
            case 's': if (!goingUp) { player.dx = 0; player.dy = 1; } break;
            case 'ArrowLeft':
            case 'a': if (!goingRight) { player.dx = -1; player.dy = 0; } break;
            case 'ArrowRight':
            case 'd': if (!goingLeft) { player.dx = 1; player.dy = 0; } break;
        }
    });

    socket.on('resetGame', () => {
         // Implement per-room reset if needed, simpler to just use startGame logic
         if (currentRoomId && rooms[currentRoomId]) {
             // Reset logic inside Room class could be added, 
             // for now reusing re-creation logic or just let startGame handle it if we reset state
             const room = rooms[currentRoomId];
             room.foods = [createFood(), createFood()];
             for (let id in room.players) {
                const p = room.players[id];
                if (p.isP1) { p.snake = [{x: 10, y: 10}, {x: 9, y: 10}, {x: 8, y: 10}]; p.dx = 1; p.dy = 0; }
                else { p.snake = [{x: 20, y: 10}, {x: 21, y: 10}, {x: 22, y: 10}]; p.dx = -1; p.dy = 0; }
            }
            io.to(currentRoomId).emit('gameState', { players: room.players, foods: room.foods });
         }
    });

    function joinRoom(socket, roomId) {
        if (!rooms[roomId]) return;
        const room = rooms[roomId];

        if (room.addPlayer(socket.id)) {
            socket.join(roomId);
            currentRoomId = roomId;
            socket.emit('joinedRoom', { roomId, isHost: room.players[socket.id].isP1 });
            io.to(roomId).emit('playerJoined', room.players); // Notify room
            io.emit('roomList', getRoomList()); // Notify everyone else
        } else {
            socket.emit('roomFull');
        }
    }
});

function getRoomList() {
    return Object.values(rooms).map(r => ({
        id: r.id,
        count: Object.keys(r.players).length,
        status: r.status
    }));
}

server.listen(3000, () => {
  console.log('listening on *:3000');
});
