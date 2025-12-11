const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreElement = document.getElementById('score'); // Elemento que mostra a pontuação
const highScoreElement = document.getElementById('highScore'); // Elemento do High Score
const startBtn = document.getElementById('startBtn'); // Botão para iniciar
const pauseBtn = document.getElementById('pauseBtn'); // Botão para pausar
const resetBtn = document.getElementById('resetBtn'); // Botão para reiniciar
const modeBtn = document.getElementById('modeBtn'); // Botão de Modo
// Botão de Modo já declarado anteriormente
const poisonTimerP1 = document.getElementById('poison-timer-p1'); // Timer P1
const poisonTimerP2 = document.getElementById('poison-timer-p2'); // Timer P2

// Lobby UI Elements
const lobbyContainer = document.getElementById('lobby-container');
const roomListElement = document.getElementById('room-list');
const createRoomBtn = document.getElementById('createRoomBtn');
const startGameBtn = document.getElementById('startGameBtn');
const lobbyStatus = document.getElementById('lobby-status');

// Lobby State
let currentRoomId = null;
let isHost = false;

const gridSize = 20; // Tamanho de cada quadrado da grade (20x20 pixels)
const tileCount = canvas.width / gridSize; // Quantidade de quadrados na tela

if (window.location.protocol === 'file:') {
    alert("ERRO: Para jogar online, você DEVE acessar pelo navegador em: http://localhost:3000\n\nNão abra o arquivo HTML diretamente!");
}

// Configurações de Velocidade
const NORMAL_SPEED = 100;
const FAST_SPEED = 50; // Mais rápido (menor intervalo)
// Estados Individuais dos Jogadores
const createPlayerState = () => ({
    poisoned: false,
    speedBoosted: false,
    moveInterval: NORMAL_SPEED,
    accumulator: 0,
    timers: { speed: null, poison: null, poisonEnd: 0 }
});

let p1State = createPlayerState();
let p2State = createPlayerState(); 

let gameMode = 'pve'; // 'solo', 'pve', 'pvp', 'online'
let socket = null;
let onlineState = null; // Stores server game state

let score = 0;
let highScore = localStorage.getItem('snakeHighScore') || 0; // Recupera recorde salvo
let snake = [];
let enemySnake = []; // Cobra inimiga (ou Player 2)
let foods = []; // Array de comidas (agora são duas)

// Player 1 (Azul)
let dx = 0; 
let dy = 0; 
let changingDirection = false;

// Player 2 (Vermelho - PvP)
let dx2 = 0;
let dy2 = 0;
let changingDirection2 = false;

let gameInterval = null; // Guarda o intervalo do loop do jogo
let isPaused = false;
let isGameRunning = false;

// Estados de Morte (PvP)
let isDead1 = false;
let isDead2 = false;

// Cores do Jogo
const snakeColor = '#00d4ff'; // Cor do corpo da cobra (Ciano)
const snakeHeadColor = '#008fb3'; // Cor da cabeça da cobra
const enemyColor = '#ff3333'; // Cor do corpo do inimigo (Vermelho)
const enemyHeadColor = '#b30000'; // Cor da cabeça do inimigo
let foodColor = '#ff3366';  // Cor da comida (inicial - será randomizada)
const gridColor = '#0b1d3d'; // Cor de fundo (não usado diretamente no fillRect, mas referência)

// Variáveis para o sistema de veneno
const POISON_DURATION = 6000; // 6 segundos
// Variáveis antigas removidas (convertidas para p1State/p2State)

// Função para Inicializar/Resetar o Jogo
function initGame() {
    // A cobra começa com 3 partes (tamanho 3)
    snake = [
        { x: 10, y: 10 }, // Cabeça
        { x: 9, y: 10 },  // Corpo
        { x: 8, y: 10 }   // Cauda
    ];
    
    isDead1 = false;
    isDead2 = false;

    // Inimigo começa no canto oposto (apenas no versus/pve ou pvp)
    if (gameMode === 'pve' || gameMode === 'pvp') {
        enemySnake = [
            { x: tileCount - 10, y: 10 }, 
            { x: tileCount - 9, y: 10 },
            { x: tileCount - 8, y: 10 }
        ];
    } else {
        enemySnake = []; // Remove inimigo do jogo (Solo)
    }

    score = 0;
    dx = 0; // Parada no início
    dy = 0;
    dx2 = 0; // Player 2 parada
    dy2 = 0;
    scoreElement.innerText = score;
    highScoreElement.innerText = highScore; // Atualiza display do recorde
    
    p1State = createPlayerState();
    p2State = createPlayerState();

    // Reset visual effects
    // Reset visual effects
    document.getElementById('game-container').classList.remove('poisoned-p1', 'poisoned-p2'); 
    poisonTimerP1.classList.add('hidden');
    poisonTimerP2.classList.add('hidden');

    foods = []; // Limpa comidas
    placeFood(); // Coloca comida 1
    placeFood(); // Coloca comida 2
    
    draw(); // Desenha a tela
    isGameRunning = false;
    isPaused = false;
    updateButtons(); // Atualiza os botões
}

// Game Loop Variables
let lastRenderTime = 0;
let animationFrameId;

// Começa o jogo
function startGame() {
    // Se o jogo já está rodando e não está pausado, não faz nada
    if (isGameRunning && !isPaused) return;

    if (!isGameRunning) {
        isGameRunning = true;
        dx = 1; // P1 começa para direita
        dy = 0;
        
        if (gameMode === 'pvp') {
            dx2 = -1; // P2 começa para esquerda
            dy2 = 0;
        }
    }

    isPaused = false;
    updateButtons();
    
    // Inicializa som (precisa de interação do usuário)
    if (typeof sounds !== 'undefined') sounds.init();

    // Inicia o loop de animação
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    lastRenderTime = performance.now();
    animationFrameId = requestAnimationFrame(mainLoop);
}

// Pausa o jogo
function pauseGame() {
    if (!isGameRunning || isPaused) return;
    isPaused = true;
    cancelAnimationFrame(animationFrameId); // Para o loop
    updateButtons();
}

// Reinicia o jogo
function resetGame() {
    // Se estiver online, manda comando pro server
    if (gameMode === 'online' && socket) {
        socket.emit('resetGame');
        return;
    }

    cancelAnimationFrame(animationFrameId);
    initGame();
    poisonTimerP1.classList.add('hidden'); 
    poisonTimerP2.classList.add('hidden'); 
}

// Atualiza a aparência e estado dos botões
function updateButtons() {
    startBtn.disabled = isGameRunning && !isPaused;
    pauseBtn.disabled = !isGameRunning || isPaused;
    startBtn.innerText = isPaused ? "Continuar" : "Iniciar";
}

// Mantendo referência ao tempo acumulado para movimento da cobra
let accumulator = 0;
// const moveInterval = 100; // REMOVIDO: Usaremos currentMoveInterval dinâmico

function mainLoop(currentTime) {
    if (isPaused || !isGameRunning) return;

    animationFrameId = requestAnimationFrame(mainLoop);

    const secondsSinceLastRender = (currentTime - lastRenderTime) / 1000;
    
    // Se o tempo for muito grande (pulou aba, etc), limita
    if (secondsSinceLastRender > 0.5) {
      lastRenderTime = currentTime;
      return;
    }
    
    // Acumula tempo para lógica de jogo
    // Multiplicamos por 1000 para converter seconds em ms se moveInterval for ms,
    // Mas aqui secondsSinceLastRender é segundos. Vamos usar milissegundos direto.
    const deltaTime = currentTime - lastRenderTime;
    lastRenderTime = currentTime;
    
    // Atualiza acumuladores independentes
    p1State.accumulator += deltaTime;
    p2State.accumulator += deltaTime;

    // Update P1
    while (p1State.accumulator >= p1State.moveInterval) {
        updateP1();
        p1State.accumulator -= p1State.moveInterval;
    }

    // Update P2
    while (p2State.accumulator >= p2State.moveInterval) {
        updateP2();
        p2State.accumulator -= p2State.moveInterval;
    }

    // Desenha a cada frame (60 FPS)
    draw();
}

// Atualiza Lógica Player 1
function updateP1() {
    // UI do Veneno (Apenas P1 por enquanto)
    if (p1State.poisoned) {
        const remaining = Math.max(0, p1State.timers.poisonEnd - Date.now());
        poisonTimerP1.innerText = (remaining / 1000).toFixed(1) + 's';
        if (remaining <= 0) poisonTimerP1.innerText = "0.0s";
    }

    changingDirection = false; 
    moveSnake(); // Mecânica de movimento (usa dx/dy globais por enquanto)

    if (gameMode === 'pvp') {
        if (!isDead1 && checkCollisionP1()) {
            isDead1 = true;
            sounds.playGameOver();
        }
        if (isDead1 && isDead2) gameOver();
    } else {
        if (checkCollisionP1()) gameOver();
    }
    
    if (!isDead1) checkFoodCollision(snake, true, p1State); 
}

// Atualiza Lógica Player 2
function updateP2() {
    changingDirection2 = false;
    moveEnemySnake();

    // UI do Veneno P2
    if (p2State.poisoned) {
        const remaining = Math.max(0, p2State.timers.poisonEnd - Date.now());
        poisonTimerP2.innerText = (remaining / 1000).toFixed(1) + 's';
        if (remaining <= 0) poisonTimerP2.innerText = "0.0s";
    }

    if (gameMode === 'pvp') {
        if (!isDead2 && checkCollisionP2()) {
            isDead2 = true;
            sounds.playGameOver();
        }
        if (isDead1 && isDead2) gameOver();
    } else {
        // Em PvE, colisão do inimigo não mata o jogo (ele só existe para atrapalhar)
        // Mas se ele bater em você, o checkCollisionP1 já pega.
        // Se ele bater na parede, podia morrer/resetar? Vamos manter ele 'imortal' no PvE ou simples.
        // O código anterior não matava o jogo se o inimigo batesse na parede no PvE, só o player.
    }

    if (!isDead2) checkFoodCollision(enemySnake, false, p2State); 
}

// Lógica de movimento da cobra
function moveSnake() {
    if (isDead1) return; // Se morto, não move
    // Calcula nova posição da cabeça baseada na direção (dx, dy)
    const head = { x: snake[0].x + dx, y: snake[0].y + dy };
    snake.unshift(head); // Adiciona nova cabeça no início do array
    snake.pop(); // Remove a última parte (cauda) para manter o tamanho (a menos que cresça)
}

// Lógica de movimento do Inimigo (IA Simples)
// Lógica de movimento do Inimigo (IA ou PvP)
function moveEnemySnake() {
    if (gameMode === 'online') return; // GUARDA ESTRITA: NO AI IN ONLINE
    if (enemySnake.length === 0) return; // Se não tiver inimigo, não faz nada
    if (gameMode === 'pvp' && isDead2) return; // Se P2 morto, não move

    const head = enemySnake[0];

    // MODO PVP: Controle Manual
    if (gameMode === 'pvp') {
        // Se estiver parado (dx2=0, dy2=0), não move (espera input)
        if (dx2 === 0 && dy2 === 0) return;

        const newHead = { x: head.x + dx2, y: head.y + dy2 };
        enemySnake.unshift(newHead);
        enemySnake.pop();
        return;
    }

    // MODO PVE: IA Simples
    let closestFood = null;
    let minDist = Infinity;

    // 1. Acha a comida mais próxima
    foods.forEach(f => {
        const dist = Math.abs(head.x - f.x) + Math.abs(head.y - f.y);
        if (dist < minDist) {
            minDist = dist;
            closestFood = f;
        }
    });

    // 2. Determina direção preferida
    let targetX = head.x;
    let targetY = head.y;
    
    if (closestFood) {
        targetX = closestFood.x;
        targetY = closestFood.y;
    } else {
        // Fallback se não tiver comida (?)
        targetX = tileCount / 2;
        targetY = tileCount / 2;
    }

    // 3. Verifica movimentos possíveis (Cima, Baixo, Esquerda, Direita)
    const moves = [
        { dx: 0, dy: -1 }, // Cima
        { dx: 0, dy: 1 },  // Baixo
        { dx: -1, dy: 0 }, // Esquerda
        { dx: 1, dy: 0 }   // Direita
    ];

    // Filtra movimentos seguros
    const safeMoves = moves.filter(move => {
        const nextX = head.x + move.dx;
        const nextY = head.y + move.dy;

        // Bateu na parede?
        if (nextX < 0 || nextX >= tileCount || nextY < 0 || nextY >= tileCount) return false;

        // Bateu no Player?
        for (let part of snake) {
            if (part.x === nextX && part.y === nextY) return false;
        }

        // Bateu nele mesmo?
        // Ignora a cauda pois ela vai se mover (a menos que tenha crescido, mas vamos simplificar)
        // Usamos enemySnake.length - 1 para ignorar a cauda atual
        for (let i = 0; i < enemySnake.length - 1; i++) {
            if (enemySnake[i].x === nextX && enemySnake[i].y === nextY) return false;
        }

        return true;
    });

    // 4. Escolhe o melhor movimento dentre os seguros
    let bestMove = null;
    minDist = Infinity;

    if (safeMoves.length > 0) {
        // Tenta achar o movimento que aproxima da comida
        safeMoves.forEach(move => {
            const nextX = head.x + move.dx;
            const nextY = head.y + move.dy;
            const dist = Math.abs(nextX - targetX) + Math.abs(nextY - targetY);
            
            if (dist < minDist) {
                minDist = dist;
                bestMove = move;
            }
        });
    } else {
        // Sem movimentos seguros! (Encurralado)
        // Tenta continuar em frente para morrer com dignidade ou espera
        // Vamos deixar ele parado ou colidir propositalmente (game over logic pega depois)
        // Para evitar travamento, vamos não mover
        return; 
    }

    if (bestMove) {
        const newHead = { x: head.x + bestMove.dx, y: head.y + bestMove.dy };
        enemySnake.unshift(newHead);
        enemySnake.pop();
    }
}

// Aumenta o tamanho da cobra
function growSnake(targetSnake) {
    const tail = targetSnake[targetSnake.length - 1];
    targetSnake.push({ ...tail }); // Duplica o último segmento
}

// Posiciona a comida aleatoriamente
function placeFood() {
    // Se já tiver 2 ou mais comidas, não adiciona
    if (foods.length >= 2) return;

    let type = 'normal';
    const rand = Math.random();
    if (rand < 0.2) type = 'special'; // 20% Poison
    else if (rand < 0.35) type = 'speed'; // 15% Speed (0.2 a 0.35)

    const newFood = {
        x: Math.floor(Math.random() * tileCount),
        y: Math.floor(Math.random() * tileCount),
        type: type 
    };

    // Garante que a comida não apareça em cima da cobra DO JOGADOR
    for (let part of snake) {
        if (part.x === newFood.x && part.y === newFood.y) {
            placeFood(); // Recursivo
            return;
        }
    }
    
    // Garante que a comida não apareça em cima da cobra DO INIMIGO
    for (let part of enemySnake) {
        if (part.x === newFood.x && f.y === newFood.y) {
            placeFood(); // Recursivo
            return;
        }
    }
    
    // Garante que não apareça em cima de outra comida
    for (let f of foods) {
        if (f.x === newFood.x && f.y === newFood.y) {
            placeFood();
            return;
        }
    }

    foods.push(newFood);
}

// Verifica colisões para Player 1
function checkCollisionP1() {
    const head = snake[0];

    // Paredes
    if (head.x < 0 || head.x >= tileCount || head.y < 0 || head.y >= tileCount) return true;

    // Próprio corpo
    for (let i = 1; i < snake.length; i++) {
        if (head.x === snake[i].x && head.y === snake[i].y) return true;
    }
    
    // Inimigo (Se existir)
    for (let part of enemySnake) {
        if (head.x === part.x && head.y === part.y) return true;
    }

    return false;
}

// Verifica colisões para Player 2 (Enemy Snake no PvP)
function checkCollisionP2() {
    if (enemySnake.length === 0) return false;
    const head = enemySnake[0];

    // Paredes
    if (head.x < 0 || head.x >= tileCount || head.y < 0 || head.y >= tileCount) return true;

    // Próprio corpo
    for (let i = 1; i < enemySnake.length; i++) {
        if (head.x === enemySnake[i].x && head.y === enemySnake[i].y) return true;
    }

    // Player 1
    for (let part of snake) {
        if (head.x === part.x && head.y === part.y) return true;
    }

    return false;
}

// Mantendo antiga função por compatibilidade ou removendo? Vamos remover e usar as novas.
// function checkCollision() { ... } removida via replace

// Verifica se a cabeça está na mesma posição DE ALGUMA comida
function checkFoodCollision(targetSnake, isPlayer, playerState) {
    if (targetSnake.length === 0) return;

    const head = targetSnake[0];
    const foodIndex = foods.findIndex(f => f.x === head.x && f.y === head.y);
    
    if (foodIndex !== -1) {
        const eatenFood = foods[foodIndex];
        foods.splice(foodIndex, 1);
        
        // Scores
        if (isPlayer) {
            score += 10;
            if (eatenFood.type === 'special') score += 20;
            else if (eatenFood.type === 'speed') score += 15;
            
            if (score > highScore) {
                highScore = score;
                localStorage.setItem('snakeHighScore', highScore);
                highScoreElement.innerText = highScore;
            }
            scoreElement.innerText = score;
        }

        // Aplica Efeitos
        if (eatenFood.type === 'special') {
            activatePoisonEffect(targetSnake, playerState, isPlayer);
            if (isPlayer) sounds.playPoison();
        } else if (eatenFood.type === 'speed') {
            activateSpeedEffect(playerState);
            if (isPlayer) sounds.playSpeed();
        } else {
             if (isPlayer) sounds.playEat();
        }

        // Efeito Shake (Só para o Player 1 visualmente)
        if (isPlayer) {
            const container = document.getElementById('game-container');
            container.classList.remove('shake'); 
            void container.offsetWidth; 
            container.classList.add('shake');
        }
        
        growSnake(targetSnake);
        placeFood();
    }
}

// Fim de Jogo
function gameOver() {
    cancelAnimationFrame(animationFrameId);
    isGameRunning = false;
    sounds.playGameOver();
    alert(`Fim de Jogo! Sua pontuação: ${score}`);
    initGame();
}


// Variável para animação de cor (RGB Cascade)
let hueOffset = 0;

// Função de Desenho (Renderização)
function draw() {
    // Limpa a tela
    // Fundo padrão (a cor verde agora vem do CSS overlay .poisoned)
    ctx.fillStyle = '#000c1f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Atualiza o offset de cor para criar o efeito de "cascata"
    hueOffset += 1; // Ajustado para 60 FPS (antes era 5 a 10fps)
    if (hueOffset >= 360) hueOffset = 0;

    // Desenha as Comidas
    foods.forEach(food => {
        if (food.type === 'special') {
            // Fruta Especial (Veneno)
            const flashHue = (hueOffset * 5) % 360; 
            ctx.fillStyle = `hsl(${flashHue}, 100%, 60%)`;
            ctx.shadowColor = `hsl(${flashHue}, 100%, 80%)`;
            ctx.shadowBlur = 20;
        } else if (food.type === 'speed') {
            // Fruta de Velocidade
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = '#ffffff';
            ctx.shadowBlur = 15;
        } else {
            // Fruta Normal (usa randomização simples visual aqui se quiser, ou cor fixa)
            ctx.fillStyle = '#ff3366';
            ctx.shadowColor = '#ff3366'; 
            ctx.shadowBlur = 15;
        }
        
        ctx.beginPath();
        ctx.roundRect(food.x * gridSize, food.y * gridSize, gridSize, gridSize, 8);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Desenha bolinhas se for speed fruit
        if (food.type === 'speed') {
            const cx = food.x * gridSize + gridSize / 2;
            const cy = food.y * gridSize + gridSize / 2;
            const dotSize = 3;
            
            ctx.fillStyle = '#ff0000'; ctx.beginPath(); ctx.arc(cx - 5, cy - 5, dotSize/2, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#00ff00'; ctx.beginPath(); ctx.arc(cx + 5, cy - 5, dotSize/2, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#0000ff'; ctx.beginPath(); ctx.arc(cx - 5, cy + 5, dotSize/2, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#ffff00'; ctx.beginPath(); ctx.arc(cx + 5, cy + 5, dotSize/2, 0, Math.PI*2); ctx.fill();
        }
    });

    // Helper para desenhar uma cobra
    const drawSnake = (currentSnake, headColor, bodyColorFunc) => {
        for (let i = 0; i < currentSnake.length; i++) {
            const segment = currentSnake[i];
            const segX = segment.x * gridSize;
            const segY = segment.y * gridSize;

            // Determina a cor
            if (i === 0) {
                ctx.fillStyle = headColor; 
            } else {
                ctx.fillStyle = bodyColorFunc(i);
            }

            // Lógica de Conexão para Bordas Arredondadas
            const r = gridSize / 2;
            let tl = r, tr = r, br = r, bl = r;

            const prev = currentSnake[i - 1]; 
            const next = currentSnake[i + 1]; 

            const checkNeighbor = (neighbor) => {
                if (!neighbor) return;
                if (neighbor.x === segment.x && neighbor.y === segment.y - 1) { tl = 0; tr = 0; } 
                else if (neighbor.x === segment.x && neighbor.y === segment.y + 1) { bl = 0; br = 0; } 
                else if (neighbor.x === segment.x - 1 && neighbor.y === segment.y) { tl = 0; bl = 0; } 
                else if (neighbor.x === segment.x + 1 && neighbor.y === segment.y) { tr = 0; br = 0; }
            };

            checkNeighbor(prev);
            checkNeighbor(next);

            ctx.beginPath();
            if (ctx.roundRect) {
                 ctx.roundRect(segX, segY, gridSize + 1, gridSize + 1, [tl, tr, br, bl]);
            } else {
                ctx.rect(segX, segY, gridSize + 1, gridSize + 1);
            }
            ctx.fill();
            
            // Olhos na cabeça (apenas ilustrativo) - simplificado
            if (i === 0) {
                 ctx.fillStyle = 'white';
                 ctx.beginPath();
                 ctx.arc(segX + 5, segY + 5, 2, 0, Math.PI * 2);
                 ctx.arc(segX + 15, segY + 5, 2, 0, Math.PI * 2);
                 ctx.fill();
            }
        }
    };

    // Desenha Player
    drawSnake(snake, isDead1 ? '#555' : snakeHeadColor, (i) => {
        if (isDead1) return '#777';
        const hue = (i * 5 + hueOffset) % 360; 
        return `hsl(${hue}, 100%, 50%)`;
    });
    
    // Desenha Inimigo
    drawSnake(enemySnake, isDead2 ? '#555' : enemyHeadColor, (i) => isDead2 ? '#777' : enemyColor);
}

// Ativa o Efeito de Veneno (Individual)
function activatePoisonEffect(targetSnake, playerState, isP1) {
    clearTimeout(playerState.timers.poison);
    playerState.poisoned = true;
    
    // Visual apenas se for P1
    if (isP1) {
        document.getElementById('game-container').classList.add('poisoned-p1');
        poisonTimerP1.classList.remove('hidden');
    } else {
        document.getElementById('game-container').classList.add('poisoned-p2');
        poisonTimerP2.classList.remove('hidden');
    }
    
    playerState.timers.poisonEnd = Date.now() + POISON_DURATION;

    // Inverte a cobra
    targetSnake.reverse();
    
    // Recalcula direção (Gambiarra necessária pois dx/dy são globais para P1 e P2)
    // Se for P1
    if (isP1 && targetSnake.length > 1) {
        dx = targetSnake[0].x - targetSnake[1].x;
        dy = targetSnake[0].y - targetSnake[1].y;
    } 
    // Se for P2
    else if (!isP1 && targetSnake.length > 1) {
        dx2 = targetSnake[0].x - targetSnake[1].x;
        dy2 = targetSnake[0].y - targetSnake[1].y;
    }
    
    playerState.timers.poison = setTimeout(() => deactivatePoisonEffect(playerState, isP1), POISON_DURATION);
}

function deactivatePoisonEffect(playerState, isP1) {
    playerState.poisoned = false;
    if (isP1) {
        document.getElementById('game-container').classList.remove('poisoned-p1');
        poisonTimerP1.classList.add('hidden');
    } else {
        document.getElementById('game-container').classList.remove('poisoned-p2');
        poisonTimerP2.classList.add('hidden');
    }
}

// Efeitos de Velocidade (Individual)
function activateSpeedEffect(playerState) {
    clearTimeout(playerState.timers.speed);
    playerState.speedBoosted = true;
    playerState.moveInterval = FAST_SPEED;
    
    playerState.timers.speed = setTimeout(() => {
        playerState.speedBoosted = false;
        playerState.moveInterval = NORMAL_SPEED;
    }, 5000);
}

// Desativa Speed (Genérico para reset)
function deactivateSpeedEffect() {
    // Chamado no reset, limpa tudo
}

// Controle do Teclado
document.addEventListener('keydown', (e) => {
    // Permite iniciar o jogo com as setas (apenas modo local)
    if (!isGameRunning && gameMode !== 'online' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(e.key)) {
        startGame();
    }

    if (!isGameRunning || isPaused) return;

    let key = e.key;

    // Inversão P1
    if (p1State.poisoned) {
        const keyMap = { 'ArrowUp': 'ArrowDown', 'ArrowDown': 'ArrowUp', 'ArrowLeft': 'ArrowRight', 'ArrowRight': 'ArrowLeft' };
        if (keyMap[key]) key = keyMap[key];
    }

    // Inversão P2
    if (p2State.poisoned) {
         const keyMapP2 = { 'w': 's', 's': 'w', 'a': 'd', 'd': 'a', 'W': 'S', 'S': 'W', 'A': 'D', 'D': 'A' };
         if (keyMapP2[key]) key = keyMapP2[key];
    }

    // Teclas Player 1 (Setas)
    const goingUp = dy === -1;
    const goingDown = dy === 1;
    const goingRight = dx === 1;
    const goingLeft = dx === -1;

    // Teclas Player 2 (WASD) - Apenas se PvP
    const p2GoingUp = dy2 === -1;
    const p2GoingDown = dy2 === 1;
    const p2GoingRight = dx2 === 1;
    const p2GoingLeft = dx2 === -1;

    switch (key) {
        // --- Player 1 ---
        case 'ArrowUp':
            if (gameMode === 'online' && socket) { socket.emit('keydown', 'ArrowUp'); return; }
            if (!goingDown && !changingDirection) { dx = 0; dy = -1; changingDirection = true; } break;
        case 'ArrowDown':
            if (gameMode === 'online' && socket) { socket.emit('keydown', 'ArrowDown'); return; }
            if (!goingUp && !changingDirection) { dx = 0; dy = 1; changingDirection = true; } break;
        case 'ArrowLeft':
            if (gameMode === 'online' && socket) { socket.emit('keydown', 'ArrowLeft'); return; }
            if (!goingRight && !changingDirection) { dx = -1; dy = 0; changingDirection = true; } break;
        case 'ArrowRight':
            if (gameMode === 'online' && socket) { socket.emit('keydown', 'ArrowRight'); return; }
            if (!goingLeft && !changingDirection) { dx = 1; dy = 0; changingDirection = true; } break;

        // --- Player 2 (WASD) ---
        case 'w':
        case 'W':
            if (gameMode === 'pvp' && !p2GoingDown && !changingDirection2) { dx2 = 0; dy2 = -1; changingDirection2 = true; } break;
        case 's':
        case 'S':
            if (gameMode === 'pvp' && !p2GoingUp && !changingDirection2) { dx2 = 0; dy2 = 1; changingDirection2 = true; } break;
        case 'a':
        case 'A':
            if (gameMode === 'pvp' && !p2GoingRight && !changingDirection2) { dx2 = -1; dy2 = 0; changingDirection2 = true; } break;
        case 'd':
        case 'D':
            if (gameMode === 'pvp' && !p2GoingLeft && !changingDirection2) { dx2 = 1; dy2 = 0; changingDirection2 = true; } break;
    }
});

startBtn.addEventListener('click', startGame);
pauseBtn.addEventListener('click', pauseGame);
resetBtn.addEventListener('click', resetGame);
// Inicializa Socket se estivermos em modo online
function initOnlineGame() {
    // Show Lobby immediately
    try {
        lobbyContainer.classList.remove('hidden');
    } catch (e) {
        console.error("Lobby container element missing!");
        return;
    }

    if (typeof io === 'undefined') {
        alert("Erro: Biblioteca Socket.IO não carregada.\nCertifique-se de acessar via http://localhost:3000");
        return;
    }

    if (!socket) {
        socket = io();
        
        socket.on('connect', () => {
            console.log('Connected to server');
            lobbyStatus.innerText = "Conectado. Escolha uma sala.";
        });

        socket.on('roomList', (rooms) => {
            updateRoomList(rooms);
        });

        socket.on('joinedRoom', (data) => {
            currentRoomId = data.roomId;
            isHost = data.isHost;
            lobbyStatus.innerText = `Na Sala: ${currentRoomId} ` + (isHost ? "(Host)" : "(Visitante)");
            startGameBtn.disabled = !isHost;
        });

        socket.on('playerJoined', (players) => {
             const count = Object.keys(players).length;
             lobbyStatus.innerText = `Sala: ${currentRoomId} (${count}/2 Jogadores)`;
             if (isHost && count >= 2) startGameBtn.disabled = false;
        });

        socket.on('gameStarted', () => {
             lobbyContainer.classList.add('hidden'); // Hide Lobby when game starts
             canvas.style.display = 'block'; 
        });

        socket.on('gameState', (state) => {
            onlineState = state;
            if (gameMode === 'online') {
                requestAnimationFrame(() => drawOnline());
            }
        });
        
        socket.on('roomFull', () => {
            alert('Sala cheia! Tente outra.');
        });
    }

    socket.emit('refreshRooms');
}

function updateRoomList(rooms) {
    roomListElement.innerHTML = '';
    rooms.forEach(room => {
        const li = document.createElement('li');
        li.innerText = `${room.id} (${room.count}/2) - ${room.status === 'playing' ? 'Jogando' : 'Aguardando'}`;
        
        if (room.count < 2 && room.status === 'waiting') {
            li.onclick = () => {
                // Remove seleção visual de outros
                Array.from(roomListElement.children).forEach(c => c.classList.remove('selected'));
                li.classList.add('selected');
                socket.emit('joinRoom', room.id);
            };
        } else {
             li.style.opacity = 0.5;
             li.style.cursor = 'default';
        }
        roomListElement.appendChild(li);
    });
}

// Lobby Buttons
createRoomBtn.addEventListener('click', () => {
    if (socket) socket.emit('createRoom');
});

startGameBtn.addEventListener('click', () => {
    if (socket && isHost) socket.emit('startGame');
});

function drawOnline() {
    if (!onlineState) return;
    
    // Clear screen
    ctx.fillStyle = '#000c1f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Update Hue Offset for animation
    hueOffset += 1;
    if (hueOffset >= 360) hueOffset = 0;

    // Draw Foods
    onlineState.foods.forEach(food => {
        if (food.type === 'special') {
            const flashHue = (hueOffset * 5) % 360; 
            ctx.fillStyle = `hsl(${flashHue}, 100%, 60%)`;
            ctx.shadowColor = `hsl(${flashHue}, 100%, 80%)`;
            ctx.shadowBlur = 20;
        } else if (food.type === 'speed') {
            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = '#ffffff';
            ctx.shadowBlur = 15;
        } else {
            ctx.fillStyle = '#ff3366';
            ctx.shadowColor = '#ff3366'; 
            ctx.shadowBlur = 15;
        }
        
        ctx.beginPath();
        if (ctx.roundRect) {
             ctx.roundRect(food.x * gridSize, food.y * gridSize, gridSize, gridSize, 8);
        } else {
             ctx.rect(food.x * gridSize, food.y * gridSize, gridSize, gridSize);
        }
        ctx.fill();
        ctx.shadowBlur = 0;

        if (food.type === 'speed') {
            const cx = food.x * gridSize + gridSize / 2;
            const cy = food.y * gridSize + gridSize / 2;
            const dotSize = 3;
            ctx.fillStyle = '#ff0000'; ctx.beginPath(); ctx.arc(cx - 5, cy - 5, dotSize/2, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#00ff00'; ctx.beginPath(); ctx.arc(cx + 5, cy - 5, dotSize/2, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#0000ff'; ctx.beginPath(); ctx.arc(cx - 5, cy + 5, dotSize/2, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#ffff00'; ctx.beginPath(); ctx.arc(cx + 5, cy + 5, dotSize/2, 0, Math.PI*2); ctx.fill();
        }
    });
    
    // Helper para desenhar (internal to drawOnline to access ctx)
    const drawSnakeOnline = (currentSnake, headColor, bodyColorFunc) => {
        for (let i = 0; i < currentSnake.length; i++) {
            const segment = currentSnake[i];
            const segX = segment.x * gridSize;
            const segY = segment.y * gridSize;

            if (i === 0) ctx.fillStyle = headColor; 
            else ctx.fillStyle = bodyColorFunc(i);

            // Rounded Corners Logic
            const r = gridSize / 2;
            let tl = r, tr = r, br = r, bl = r;
            const prev = currentSnake[i - 1]; 
            const next = currentSnake[i + 1]; 
            const checkNeighbor = (neighbor) => {
                if (!neighbor) return;
                if (neighbor.x === segment.x && neighbor.y === segment.y - 1) { tl = 0; tr = 0; } 
                else if (neighbor.x === segment.x && neighbor.y === segment.y + 1) { bl = 0; br = 0; } 
                else if (neighbor.x === segment.x - 1 && neighbor.y === segment.y) { tl = 0; bl = 0; } 
                else if (neighbor.x === segment.x + 1 && neighbor.y === segment.y) { tr = 0; br = 0; }
            };
            checkNeighbor(prev);
            checkNeighbor(next);

            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(segX, segY, gridSize + 1, gridSize + 1, [tl, tr, br, bl]);
            else ctx.rect(segX, segY, gridSize + 1, gridSize + 1);
            ctx.fill();
            
            if (i === 0) {
                 ctx.fillStyle = 'white';
                 ctx.beginPath();
                 ctx.arc(segX + 5, segY + 5, 2, 0, Math.PI * 2);
                 ctx.arc(segX + 15, segY + 5, 2, 0, Math.PI * 2);
                 ctx.fill();
            }
        }
    };

    // Draw Players
    for (let id in onlineState.players) {
        const p = onlineState.players[id];
        // const isMe = socket.id === id; // Can use to highlight self if needed
        
        // Determine colors based on isP1 property from server state
        // Server state: color is sent. Let's use it or generate gradient
        
        const headColor = p.isP1 ? '#008fb3' : '#b30000';
        
        drawSnakeOnline(p.snake, headColor, (i) => {
             const hue = (i * 5 + hueOffset) % 360; 
             // If P1 use cyan-ish hue, if P2 use red-ish
             if (p.isP1) return `hsl(${hue}, 100%, 50%)`;
             return `hsl(${hue}, 100%, 50%)`; // Placeholder, maybe use p.color logic
             // Better:
             // P1 (Cyan base): hue range 180-220? Random rainbow is fine too as per original
             // Let's stick to the visual style:
             // P1 = Cyan/Blue theme. P2 = Red theme.
             // But valid css colors are sent.
        });
        
        // Override with simpler logic to respect local style exactly if possible:
        // P1
        if (p.isP1) {
             drawSnakeOnline(p.snake, '#008fb3', (i) => {
                 const hue = (i * 5 + hueOffset) % 360; 
                 return `hsl(${hue}, 100%, 50%)`;
             });
        } else {
             // P2
             drawSnakeOnline(p.snake, '#b30000', (i) => {
                 return '#ff3333'; // P2 uses static red in local mode code, let's keep it simple or rainbow?
                 // Local mode: drawSnake(enemySnake, ..., (i) => isDead2 ? '#777' : enemyColor);
             });
        }
    }
}

modeBtn.addEventListener('click', () => {
    // Ciclo: PVE -> PVP -> ONLINE -> SOLO -> PVE
    if (gameMode === 'pve') gameMode = 'pvp';
    else if (gameMode === 'pvp') gameMode = 'online';
    else if (gameMode === 'online') gameMode = 'solo';
    else gameMode = 'pve';
    
    let text = "Modo: Contra IA";
    if (gameMode === 'pvp') text = "Modo: 2 Jogadores (PvP)";
    if (gameMode === 'online') text = "Modo: ONLINE (2v2)";
    if (gameMode === 'solo') text = "Modo: Solo";
    
    modeBtn.innerText = text;
    
    if (gameMode === 'online') {
        initOnlineGame();
        if (isGameRunning) {
             isGameRunning = false;
             cancelAnimationFrame(animationFrameId);
        }
        resetBtn.disabled = true; 
        pauseBtn.disabled = true;
        startBtn.disabled = true;
    } else {
        // LEAVING ONLINE MODE
        lobbyContainer.classList.add('hidden'); // Ensure we hide it
        if (socket) {
            socket.disconnect();
            socket = null;
        }
        resetBtn.disabled = false;
        pauseBtn.disabled = false;
        startBtn.disabled = false;
        resetGame();
    }
});




// Inicializa o jogo ao carregar
initGame();
