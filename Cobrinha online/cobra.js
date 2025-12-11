
/**
 * Architecture:
 * - Renderer: Handles Canvas 2D interactions and visual effects.
 * - SoundManager: Wrapper for sounds (assumes sounds.js exists).
 * - NetworkManager: Handles Socket.IO communication.
 * - Game: Main controller, manages state, loop, and inputs.
 */

// --- CONFIGURATION ---
const CONFIG = {
    GRID_SIZE: 10,
    TILE_COUNT: 60, // 600 / 10
    SPEED: { NORMAL: 100, FAST: 50 },
    COLORS: {
        BG: '#000c1f',
        P1: { BODY: '#00d4ff', HEAD: '#008fb3' }, // Cyan
        P2: { BODY: '#ff3333', HEAD: '#b30000' }, // Red
        FOOD: { NORMAL: '#ff3366', SPECIAL: '#ff00ff', SPEED: '#ffffff' }
    }
};

// --- RENDERER CLASS ---
class Renderer {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.hueOffset = 0;
        this.width = this.canvas.width;
        this.height = this.canvas.height;
    }

    clear() {
        this.ctx.fillStyle = CONFIG.COLORS.BG;
        this.ctx.fillRect(0, 0, this.width, this.height);
    }

    draw(state, isOnline = false, mySocketId = null) {
        this.clear();
        this.updateAnimation();
        
        // Draw Foods
        if (state.foods) {
            state.foods.forEach(food => this.drawFood(food));
        }

        // Draw Players
        if (state.players) {
            // Convert object to array if needed (server sends object, local might be array)
            const players = Array.isArray(state.players) ? state.players : Object.values(state.players);
            
            players.forEach(p => {
                const isMe = isOnline && p.id === mySocketId;
                this.drawSnake(p, isMe);
            });
        }
    }

    updateAnimation() {
        this.hueOffset = (this.hueOffset + 1) % 360;
    }

    drawFood(food) {
        const { x, y, type } = food;
        const gx = x * CONFIG.GRID_SIZE;
        const gy = y * CONFIG.GRID_SIZE;
        const s = CONFIG.GRID_SIZE;

        let color = CONFIG.COLORS.FOOD.NORMAL;
        let glow = CONFIG.COLORS.FOOD.NORMAL;
        let blur = 15;

        if (type === 'special') {
            const hue = (this.hueOffset * 5) % 360;
            color = `hsl(${hue}, 100%, 60%)`;
            glow = `hsl(${hue}, 100%, 80%)`;
            blur = 20;
        } else if (type === 'speed') {
            color = CONFIG.COLORS.FOOD.SPEED;
            glow = '#ffffff';
        }

        this.ctx.shadowColor = glow;
        this.ctx.shadowBlur = blur;
        this.ctx.fillStyle = color;

        this.ctx.beginPath();
        if (this.ctx.roundRect) this.ctx.roundRect(gx, gy, s, s, 8);
        else this.ctx.rect(gx, gy, s, s);
        this.ctx.fill();
        this.ctx.shadowBlur = 0;

        // Speed dots details
        if (type === 'speed') {
            this.drawSpeedDots(gx, gy, s);
        }
    }

    drawSpeedDots(gx, gy, s) {
        const cx = gx + s / 2;
        const cy = gy + s / 2;
        const r = 1.5;
        const dots = [
            { dx: -5, dy: -5, c: '#ff0000' },
            { dx: 5, dy: -5, c: '#00ff00' },
            { dx: -5, dy: 5, c: '#0000ff' },
            { dx: 5, dy: 5, c: '#ffff00' }
        ];
        dots.forEach(d => {
            this.ctx.fillStyle = d.c;
            this.ctx.beginPath();
            this.ctx.arc(cx + d.dx, cy + d.dy, r, 0, Math.PI * 2);
            this.ctx.fill();
        });
    }

    drawSnake(player, highlight = false) {
        if (!player.snake || player.snake.length === 0) return;

        const isDead = player.dead; // Local prop
        const isP1 = player.isP1; // Server prop or local manual prop
        
        let headColor = isP1 ? CONFIG.COLORS.P1.HEAD : CONFIG.COLORS.P2.HEAD;
        if (isDead) headColor = '#555';

        // Helper to get body color
        const getBodyColor = (index) => {
             if (isDead) return '#777';
             // Visual style: simpler gradients or hue shift
             const hue = (index * 5 + this.hueOffset) % 360;
             return `hsl(${hue}, 100%, 50%)`;
        };
        
        // Highlight logic (stroke around head)
        if (highlight) {
            this.ctx.strokeStyle = '#fff';
            this.ctx.lineWidth = 2;
            const h = player.snake[0];
            this.ctx.strokeRect(h.x * CONFIG.GRID_SIZE, h.y * CONFIG.GRID_SIZE, CONFIG.GRID_SIZE, CONFIG.GRID_SIZE);
        }

        // Draw segments
        player.snake.forEach((seg, i) => {
            const sx = seg.x * CONFIG.GRID_SIZE;
            const sy = seg.y * CONFIG.GRID_SIZE;
            const s = CONFIG.GRID_SIZE;

            this.ctx.fillStyle = (i === 0) ? headColor : getBodyColor(i);

            // Rounded connection logic
            const r = s / 2;
            let tl = r, tr = r, br = r, bl = r;
            const prev = player.snake[i - 1];
            const next = player.snake[i + 1];

            const check = (n) => {
                if (!n) return;
                if (n.x === seg.x && n.y === seg.y - 1) { tl = 0; tr = 0; }
                if (n.x === seg.x && n.y === seg.y + 1) { bl = 0; br = 0; }
                if (n.x === seg.x - 1 && n.y === seg.y) { tl = 0; bl = 0; }
                if (n.x === seg.x + 1 && n.y === seg.y) { tr = 0; br = 0; }
            };
            check(prev);
            check(next);

            this.ctx.beginPath();
            if (this.ctx.roundRect) this.ctx.roundRect(sx, sy, s + 1, s + 1, [tl, tr, br, bl]);
            else this.ctx.rect(sx, sy, s + 1, s + 1);
            this.ctx.fill();

            // Eyes
            if (i === 0) {
                 this.ctx.fillStyle = 'white';
                 this.ctx.beginPath();
                 this.ctx.arc(sx + 5, sy + s/4, 2, 0, Math.PI*2);
                 this.ctx.arc(sx + s - 5, sy + s/4, 2, 0, Math.PI*2);
                 this.ctx.fill();
            }
        });
    }

    setPoisonEffect(isP1, active) {
        const id = isP1 ? 'poison-timer-p1' : 'poison-timer-p2';
        const cls = isP1 ? 'poisoned-p1' : 'poisoned-p2';
        const el = document.getElementById(id);
        const container = document.getElementById('game-container');
        
        if (active) {
            el.classList.remove('hidden');
            container.classList.add(cls);
        } else {
            el.classList.add('hidden');
            container.classList.remove(cls);
        }
    }
}

// --- NETWORK MANAGER ---
class NetworkManager {
    constructor(game) {
        this.game = game;
        this.socket = null;
        this.isConnected = false;
        this.roomId = null;
        this.isHost = false;
        this.container = document.getElementById('lobby-container');
        this.statusEl = document.getElementById('lobby-status');
        this.listEl = document.getElementById('room-list');
        this.startBtn = document.getElementById('startGameBtn');
        this.createBtn = document.getElementById('createRoomBtn');
        
        this.setupUI();
    }

    setupUI() {
        this.createBtn.addEventListener('click', () => {
            if (this.socket) this.socket.emit('createRoom');
        });
        this.startBtn.addEventListener('click', () => {
            if (this.socket && this.isHost) this.socket.emit('startGame');
        });
    }

    connect() {
        if (typeof io === 'undefined') {
            alert('Server unavailable. Check http://localhost:3000');
            return;
        }
        if (this.socket) {
            this.socket.connect();
            return;
        }

        if (this.socket) {
            this.socket.connect();
            return;
        }

        // AUTO-DETECT ENVIRONMENT
        // If we are on localhost, connect to localhost. 
        // If we are on Netlify (or any other domain), connect to your BACKEND URL.
        // YOU MUST UPDATE 'YOUR-RENDER-URL' AFTER DEPLOYING THE BACKEND.
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        const backendUrl = isLocal ? 'http://localhost:3000' : 'https://INSIRA-SUA-URL-DO-RENDER-AQUI.onrender.com';

        this.socket = io(backendUrl);
        this.socket.on('connect', () => {
            this.isConnected = true;
            this.statusEl.innerText = "Conectado. Escolha uma sala.";
        });

        this.socket.on('roomList', (rooms) => this.renderRoomList(rooms));
        
        this.socket.on('joinedRoom', ({ roomId, isHost }) => {
            this.roomId = roomId;
            this.isHost = isHost;
            this.statusEl.innerText = `Sala: ${roomId} (${isHost ? 'Host' : 'Guest'})`;
            this.startBtn.disabled = !isHost;
        });

        this.socket.on('playerJoined', (players) => {
             const count = Object.keys(players).length;
             this.statusEl.innerText = `Sala: ${this.roomId} (${count}/2)`;
             if (this.isHost && count >= 2) this.startBtn.disabled = false;
        });

        this.socket.on('countdown', (count) => {
             this.game.setRunning(false); // Ensure game loop is paused locally if any
             this.container.classList.add('hidden'); // Hide lobby
             document.getElementById('gameCanvas').style.display = 'block';
             
             // Simple overlay or title update
             const ctx = this.game.renderer.ctx;
             const w = this.game.renderer.width;
             const h = this.game.renderer.height;
             
             this.game.renderer.draw(this.game.onlineState || {players:{}, foods:[]}, true); // Redraw static state
             
             ctx.fillStyle = 'rgba(0,0,0,0.5)';
             ctx.fillRect(0, 0, w, h);
             
             ctx.fillStyle = '#fff';
             ctx.font = '50px Arial';
             ctx.textAlign = 'center';
             ctx.fillText(count > 0 ? count : 'GO!', w/2, h/2);
        });

        this.socket.on('gameStarted', () => {
             this.game.setRunning(true);
             this.container.classList.add('hidden');
             document.getElementById('gameCanvas').style.display = 'block';
        });

        this.socket.on('gameState', (state) => {
            this.game.updateOnlineState(state);
            this.game.onlineState = state; // Store for redraws
        });

        this.socket.on('gameOver', ({ winner }) => {
             // Use confirm instead of alert so user can choose to play again
             // NOTE: Only Host should trigger restart effectively, or both?
             // Since server restarts strictly on signal, let's allow anyone to request it?
             // Usually only Host. But for simplicity let both ask.
             
             if (confirm(`Fim de Jogo! Vencedor: ${winner}\nDeseja jogar novamente?`)) {
                 this.sendReset(); // Request restart
             } else {
                 this.game.reset(); // Local reset/lobby
                 this.disconnect();
             }
        });

        this.socket.on('roomFull', () => alert('Sala cheia!'));
    }

    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.isConnected = false;
        }
        this.container.classList.add('hidden');
    }

    showLobby() {
        this.container.classList.remove('hidden');
        if (this.socket) this.socket.emit('refreshRooms');
    }

    sendInput(key) {
        if (this.socket && this.isConnected) this.socket.emit('keydown', key);
    }
    
    sendReset() {
        if (this.socket) this.socket.emit('resetGame');
    }

    renderRoomList(rooms) {
        this.listEl.innerHTML = '';
        rooms.forEach((r) => {
            const li = document.createElement('li');
            li.innerText = `${r.id} (${r.count}/2) ${r.status}`;
            if (r.count < 2 && r.status === 'waiting') {
                li.onclick = () => {
                     Array.from(this.listEl.children).forEach(c => c.classList.remove('selected'));
                     li.classList.add('selected');
                     this.socket.emit('joinRoom', r.id);
                };
            } else {
                li.style.opacity = 0.5;
                li.style.cursor = 'default';
            }
            this.listEl.appendChild(li);
        });
    }
}

// --- GAME CLASS ---
class Game {
    constructor() {
        this.renderer = new Renderer('gameCanvas');
        this.network = new NetworkManager(this);
        
        // DOM Elements
        this.scoreEl = document.getElementById('score');
        this.highScoreEl = document.getElementById('highScore');
        this.ui = {
            start: document.getElementById('startBtn'),
            pause: document.getElementById('pauseBtn'),
            reset: document.getElementById('resetBtn'),
            mode: document.getElementById('modeBtn')
        };
        
        // State
        this.mode = 'pve'; // pve, pvp, solo, online
        this.running = false;
        this.paused = false;
        this.frameId = null;
        this.lastTime = 0;
        
        // Local Game State
        this.localState = {
            players: [],
            foods: []
        };
        this.score = 0;
        this.highScore = localStorage.getItem('snakeHighScore') || 0;
        this.highScoreEl.innerText = this.highScore;

        this.bindEvents();
        this.initLocal();
    }

    bindEvents() {
        this.ui.start.addEventListener('click', () => this.start());
        this.ui.pause.addEventListener('click', () => this.pause());
        this.ui.reset.addEventListener('click', () => this.reset());
        this.ui.mode.addEventListener('click', () => this.toggleMode());

        document.addEventListener('keydown', (e) => this.handleInput(e));
    }

    toggleMode() {
        const modes = ['pve', 'pvp', 'online', 'solo'];
        const currentIdx = modes.indexOf(this.mode);
        this.mode = modes[(currentIdx + 1) % modes.length];

        // Update UI Text
        let text = "Modo: Contra IA";
        if (this.mode === 'pvp') text = "Modo: PvP";
        if (this.mode === 'solo') text = "Modo: Solo";
        if (this.mode === 'online') text = "Modo: ONLINE";
        this.ui.mode.innerText = text;

        if (this.mode === 'online') {
            this.pause();
            this.network.connect();
            this.network.showLobby();
            this.ui.start.disabled = true;
            this.ui.pause.disabled = true;
            this.ui.reset.disabled = true;
        } else {
            this.network.disconnect();
            this.ui.start.disabled = false;
            this.ui.pause.disabled = false;
            this.ui.reset.disabled = false;
            this.reset();
        }
    }

    start() {
        if (this.mode === 'online') {
            // Started by network event
            return;
        }
        if (this.running && !this.paused) return;
        this.running = true;
        this.paused = false;
        this.ui.start.innerText = "Jogando...";
        this.ui.start.disabled = true;
        this.ui.pause.disabled = false;

        if (typeof sounds !== 'undefined') sounds.init();

        this.lastTime = performance.now();
        this.frameId = requestAnimationFrame((t) => this.loop(t));
    }

    pause() {
        if (this.mode === 'online') return;
        this.paused = true;
        this.ui.start.disabled = false;
        this.ui.start.innerText = "Continuar";
        cancelAnimationFrame(this.frameId);
    }

    reset() {
        this.running = false;
        this.paused = false;
        cancelAnimationFrame(this.frameId);
        
        if (this.mode === 'online') {
            this.network.sendReset(); // If supported
            return;
        }

        this.initLocal();
        this.ui.start.innerText = "Iniciar";
        this.ui.start.disabled = false;
        this.ui.pause.disabled = true;
        this.renderer.draw(this.localState);
    }
    
    setRunning(val) {
        this.running = val;
    }

    // --- GAME LOOP ---
    loop(time) {
        if (!this.running || this.paused) return;

        const delta = time - this.lastTime;
        
        // Limit logic updates (100ms = 10 updates/sec, normal speed)
        // We can use a simpler accumulator here or just fixed interval
        // Local logic:
        if (this.mode !== 'online') {
            // Logic implementation for P1 and P2
            // For brevity, using simplified fixed step for logic
            // Assuming 100ms per move for now (Basic Speed)
            const speed = CONFIG.SPEED.NORMAL;
            if (delta > speed) {
                this.updateLocal();
                this.lastTime = time;
            }
        } else {
             this.lastTime = time; // Online updates come via socket
        }

        if (this.mode !== 'online') {
             this.renderer.draw(this.localState);
        }
        
        this.frameId = requestAnimationFrame((t) => this.loop(t));
    }

    updateOnlineState(state) {
        // Convert server state to format renderer expects
        // Server sends { players: {}, foods: [] }
        // Renderer expects exactly that.
        if (this.mode === 'online') {
            this.renderer.draw(state, true, this.network.socket?.id);
        }
    }

    // --- LOCAL LOGIC (Simplified from original) ---
    initLocal() {
        this.score = 0;
        this.scoreEl.innerText = 0;
        
        // P1
        const p1 = {
            id: 'p1', isP1: true,
            snake: [{x: 10, y: 10}, {x: 9, y: 10}, {x: 8, y: 10}],
            dx: 1, dy: 0, nextDx: 1, nextDy: 0,
            dead: false
        };
        
        // P2 (Enemy/AI)
        const p2 = {
            id: 'p2', isP1: false,
            snake: (this.mode === 'pvp' || this.mode === 'pve') ? 
                   [{x: 20, y: 10}, {x: 21, y: 10}, {x: 22, y: 10}] : [],
            dx: -1, dy: 0, nextDx: -1, nextDy: 0,
            dead: false
        };

        this.localState.players = [p1, p2];
        this.localState.foods = [];
        this.spawnFood();
        this.spawnFood();
        
        // Reset timers
        document.getElementById('poison-timer-p1').classList.add('hidden');
        document.getElementById('poison-timer-p2').classList.add('hidden');
    }

    updateLocal() {
        const p1 = this.localState.players[0];
        const p2 = this.localState.players[1];

        if (!p1.dead) this.moveSnake(p1);
        if (!p2.dead && p2.snake.length > 0) {
            if (this.mode === 'pve') this.moveAI(p2, this.localState.foods[0]); // Simple AI
            else this.moveSnake(p2);
        }

        // Collisions
        if (!p1.dead && this.checkCollision(p1)) {
            p1.dead = true;
            if (typeof sounds !== 'undefined') sounds.playGameOver();
            if (this.mode === 'solo') alert(`Fim de Jogo! Pontos: ${this.score}`);
        }
        if (!p2.dead && p2.snake.length > 0 && this.checkCollision(p2)) {
            p2.dead = true;
        }

        // Food
        this.checkEat(p1);
        if (p2.snake.length > 0) this.checkEat(p2);
    }

    moveSnake(p) {
        // Apply buffered direction
        p.dx = p.nextDx;
        p.dy = p.nextDy;
        
        const head = { x: p.snake[0].x + p.dx, y: p.snake[0].y + p.dy };

        // Warp
        if (head.x < 0) head.x = CONFIG.TILE_COUNT - 1;
        if (head.x >= CONFIG.TILE_COUNT) head.x = 0;
        if (head.y < 0) head.y = CONFIG.TILE_COUNT - 1;
        if (head.y >= CONFIG.TILE_COUNT) head.y = 0;

        p.snake.unshift(head);
        p.snake.pop(); // Grow handled in checkEat
    }

    moveAI(ai, food) {
        // Very dumb AI for demo refactor stability
        const head = ai.snake[0];
        if (!food) return;

        if (head.x < food.x) { ai.nextDx = 1; ai.nextDy = 0; }
        else if (head.x > food.x) { ai.nextDx = -1; ai.nextDy = 0; }
        else if (head.y < food.y) { ai.nextDx = 0; ai.nextDy = 1; }
        else if (head.y > food.y) { ai.nextDx = 0; ai.nextDy = -1; }
        
        // Ensure no 180 turn
        if (ai.nextDx === -ai.dx && ai.nextDy === -ai.dy) {
             // force turn
             ai.nextDx = ai.dy; ai.nextDy = ai.dx;
        }
        
        this.moveSnake(ai);
    }

    checkCollision(p) {
        const head = p.snake[0];
        // Self
        for (let i = 1; i < p.snake.length; i++) {
            if (head.x === p.snake[i].x && head.y === p.snake[i].y) return true;
        }
        // Other snake
        const other = this.localState.players.find(x => x !== p);
        if (other && other.snake.length > 0) {
             for (let part of other.snake) {
                 if (head.x === part.x && head.y === part.y) return true;
             }
        }
        return false;
    }

    checkEat(p) {
        const head = p.snake[0];
        const fIdx = this.localState.foods.findIndex(f => f.x === head.x && f.y === head.y);
        if (fIdx !== -1) {
            const food = this.localState.foods[fIdx];
            this.localState.foods.splice(fIdx, 1);
            this.spawnFood();
            
            // Grow
            p.snake.push({...p.snake[p.snake.length-1]});
            
            // Score (only for P1)
            if (p.isP1) {
                let points = 10;
                if (food.type === 'special') points = 20;
                if (food.type === 'speed') points = 15;
                
                this.score += points;
                this.scoreEl.innerText = this.score;
                if (this.score > this.highScore) {
                     this.highScore = this.score;
                     localStorage.setItem('snakeHighScore', this.score);
                     this.highScoreEl.innerText = this.highScore;
                }
                
                if (typeof sounds !== 'undefined') {
                    if (food.type === 'special') sounds.playPoison();
                    else if (food.type === 'speed') sounds.playSpeed();
                    else sounds.playEat();
                }
            }

            // Apply Effects
            this.applyEffect(p, food.type);
        }
    }

    applyEffect(p, type) {
        if (type === 'special') {
            // Poison: Reverse controls? Or just visual? Original had reverse snake + controls.
            // Simplified for refactor: Reverse Snake
            p.snake.reverse();
            
            // Re-calculate direction based on new head
            if (p.snake.length > 1) {
                 p.dx = p.snake[0].x - p.snake[1].x;
                 p.dy = p.snake[0].y - p.snake[1].y;
                 p.nextDx = p.dx;
                 p.nextDy = p.dy;
            }
            
            // Trigger Visual
            this.renderer.setPoisonEffect(p.isP1, true);
            setTimeout(() => this.renderer.setPoisonEffect(p.isP1, false), 5000);
        } else if (type === 'speed') {
            // Speed: Needs faster interval in game loop context. 
            // For this fixed loop refactor, we'd need variable speed.
            // Let's implement variable speed in update logic next.
            // For now, just a placeholder or minimal effect.
        }
    }

    spawnFood() {
        if (this.localState.foods.length >= 2) return;
        const f = {
            x: Math.floor(Math.random() * CONFIG.TILE_COUNT),
            y: Math.floor(Math.random() * CONFIG.TILE_COUNT),
            type: Math.random() < 0.2 ? 'special' : (Math.random() < 0.3 ? 'speed' : 'normal')
        };
        this.localState.foods.push(f);
    }

    handleInput(e) {
        if (this.mode === 'online') {
            this.network.sendInput(e.key);
            return;
        }
        
        // P1
        const p1 = this.localState.players[0];
        const k = e.key;
        
        if ((k === 'ArrowUp' || k === 'w') && p1.dy !== 1) { p1.nextDx = 0; p1.nextDy = -1; }
        if ((k === 'ArrowDown' || k === 's') && p1.dy !== -1) { p1.nextDx = 0; p1.nextDy = 1; }
        if ((k === 'ArrowLeft' || k === 'a') && p1.dx !== 1) { p1.nextDx = -1; p1.nextDy = 0; }
        if ((k === 'ArrowRight' || k === 'd') && p1.dx !== -1) { p1.nextDx = 1; p1.nextDy = 0; }
        
        // PvP P2
        if (this.mode === 'pvp') {
            const p2 = this.localState.players[1];
            // Map WASD strictly to P2? Original code mapped arrows to P1 and WASD to P2, 
            // but also mapped WASD to P1 if single player...
            // Let's stick to Arrow=P1, WASD=P2 for PvP consistency
            if (k === 'w' && p2.dy !== 1) { p2.nextDx = 0; p2.nextDy = -1; }
            if (k === 's' && p2.dy !== -1) { p2.nextDx = 0; p2.nextDy = 1; }
            if (k === 'a' && p2.dx !== 1) { p2.nextDx = -1; p2.nextDy = 0; }
            if (k === 'd' && p2.dx !== -1) { p2.nextDx = 1; p2.nextDy = 0; }
        }
        
        // Quick restart
        if (!this.running && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) {
            this.start();
        }
    }
}

// --- INIT ---
const game = new Game();
