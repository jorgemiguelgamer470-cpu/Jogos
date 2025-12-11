const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreElement = document.getElementById('score'); // Elemento que mostra a pontuação
const highScoreElement = document.getElementById('highScore'); // Elemento do High Score
const startBtn = document.getElementById('startBtn'); // Botão para iniciar
const pauseBtn = document.getElementById('pauseBtn'); // Botão para pausar
const resetBtn = document.getElementById('resetBtn'); // Botão para reiniciar
const modeBtn = document.getElementById('modeBtn'); // Botão de Modo
const poisonTimerElement = document.getElementById('poison-timer'); // Elemento do Timer do Veneno
const poisonTimerElementP2 = document.getElementById('poison-timer-p2'); // Timer Veneno P2

const gridSize = 20; // Tamanho de cada quadrado da grade (20x20 pixels)
const tileCount = canvas.width / gridSize; // Quantidade de quadrados na tela

// Configurações de Velocidade
const NORMAL_SPEED = 100;
const FAST_SPEED = 50; // Mais rápido (menor intervalo)
let currentMoveInterval = NORMAL_SPEED; 

let gameMode = 'pve'; // 'solo', 'pve' (IA), 'pvp' (2 Jogadores)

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
let isPoisoned1 = false;
let poisonTimer1 = null;
let poisonEndTime1 = 0; 

let isPoisoned2 = false;
let poisonTimer2 = null;
let poisonEndTime2 = 0;

const POISON_DURATION = 6000; // 6 segundos

// Variáveis para o sistema de velocidade
let isSpeedBoosted = false;
let speedTimer = null;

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
    
    // Reset do veneno
    deactivatePoisonEffect(1);
    deactivatePoisonEffect(2);
    
    // Reset de velocidade
    deactivateSpeedEffect();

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
    cancelAnimationFrame(animationFrameId);
    initGame();
    poisonTimerElement.classList.add('hidden'); 
    poisonTimerElementP2.classList.add('hidden');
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
    
    accumulator += deltaTime;

    // Atualiza lógica do jogo (movimento) a cada currentMoveInterval
    while (accumulator >= currentMoveInterval) {
        updateGameLogic();
        accumulator -= currentMoveInterval;
    }

    // Desenha a cada frame (60 FPS)
    draw();
}

function updateGameLogic() {
    // Atualiza timers de veneno
    if (isPoisoned1) {
        const remaining = Math.max(0, poisonEndTime1 - Date.now());
        poisonTimerElement.innerText = "P1: " + (remaining / 1000).toFixed(1) + 's';
        if (remaining <= 0) poisonTimerElement.innerText = "P1: 0.0s";
    }
    
    if (isPoisoned2) {
        const remaining = Math.max(0, poisonEndTime2 - Date.now());
        poisonTimerElementP2.innerText = "P2: " + (remaining / 1000).toFixed(1) + 's';
         if (remaining <= 0) poisonTimerElementP2.innerText = "P2: 0.0s";
    }

    changingDirection = false; 
    changingDirection2 = false;

    moveSnake();
    moveEnemySnake(); // Move o inimigo (IA ou Player 2)
    
    if (gameMode === 'pvp') {
        // PvP: Checa mortes individuais
        if (!isDead1 && checkCollisionP1()) {
            isDead1 = true;
            sounds.playGameOver();
        }
        if (!isDead2 && checkCollisionP2()) {
            isDead2 = true;
            sounds.playGameOver();
        }

        // Fim de jogo apenas se AMBOS morrerem
        if (isDead1 && isDead2) {
            gameOver();
            return;
        }
    } else {
        // Modo Solo ou PvE: Qualquer colisão = Fim de Jogo
        if (checkCollisionP1()) {
            gameOver();
            return;
        }
    }
    
    // Checa colisão da cobra com comidas
    if (!isDead1) checkFoodCollision(snake, 1); 
    
    // Checa colisão do inimigo com comidas (P2 ou IA)
    // Na IA (mode PVE) ela não pega buffs, mas consome comida. 
    // Vamos permitir que em PVP o Player 2 pegue buffs.
    if (!isDead2) checkFoodCollision(enemySnake, gameMode === 'pvp' ? 2 : 0); 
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
        if (part.x === newFood.x && part.y === newFood.y) {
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
// Verifica se a cabeça está na mesma posição DE ALGUMA comida
// playerIndex: 1 = P1, 2 = P2, 0 = IA (sem efeitos especiais)
function checkFoodCollision(targetSnake, playerIndex) {
    if (targetSnake.length === 0) return;

    const head = targetSnake[0];
    
    // Procura índice da comida colidida
    const foodIndex = foods.findIndex(f => f.x === head.x && f.y === head.y);
    
    if (foodIndex !== -1) {
        const eatenFood = foods[foodIndex];
        
        // Remove a comida comida
        foods.splice(foodIndex, 1);
        
        // Aplica efeitos baseados no Player
        if (playerIndex === 1) {
            // P1: Ganha pontos + Efeitos
            score += 10;
            if (eatenFood.type === 'special') {
                score += 20; 
                activatePoisonEffect(1);
                sounds.playPoison();
            } else if (eatenFood.type === 'speed') {
                score += 15;
                activateSpeedEffect();
                sounds.playSpeed();
            } else {
                sounds.playEat();
            }
            
            // Verifica Recorde (Só P1 pontua)
            if (score > highScore) {
                highScore = score;
                localStorage.setItem('snakeHighScore', highScore);
                highScoreElement.innerText = highScore;
            }
            scoreElement.innerText = score;

             // Efeito Shake no Container
            const container = document.getElementById('game-container');
            container.classList.remove('shake'); 
            void container.offsetWidth; 
            container.classList.add('shake');

        } else if (playerIndex === 2) {
            // P2 (PvP): Ganha Efeitos (sem pontos globais por enquanto)
             if (eatenFood.type === 'special') {
                activatePoisonEffect(2);
                sounds.playPoison();
            } else if (eatenFood.type === 'speed') {
                activateSpeedEffect(); // Velocidade é global
                sounds.playSpeed();
            } else {
                sounds.playEat();
            }
        }
        
        // Cresce a cobra certa
        growSnake(targetSnake);
        
        // Repõe a comida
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

// Ativa o Efeito de Veneno
// Ativa o Efeito de Veneno para um jogador específico
function activatePoisonEffect(playerIdx) {
    const container = document.getElementById('game-container');
    
    if (playerIdx === 1) {
        clearTimeout(poisonTimer1);
        isPoisoned1 = true;
        poisonEndTime1 = Date.now() + POISON_DURATION;
        poisonTimerElement.classList.remove('hidden');
        poisonTimerElement.innerText = "P1: " + (POISON_DURATION / 1000).toFixed(1) + 's';
        
        container.classList.add('poisoned-p1'); // Adiciona verde
        
        // Inverte Cobra 1
        snake.reverse();
        if (snake.length > 1) {
            dx = snake[0].x - snake[1].x;
            dy = snake[0].y - snake[1].y;
        }
        
        poisonTimer1 = setTimeout(() => deactivatePoisonEffect(1), POISON_DURATION);
        
    } else if (playerIdx === 2) {
        clearTimeout(poisonTimer2);
        isPoisoned2 = true;
        poisonEndTime2 = Date.now() + POISON_DURATION;
        poisonTimerElementP2.classList.remove('hidden');
        poisonTimerElementP2.innerText = "P2: " + (POISON_DURATION / 1000).toFixed(1) + 's';
        
        container.classList.add('poisoned-p2'); // Adiciona vermelho
        
        // Inverte Cobra 2
        enemySnake.reverse();
        if (enemySnake.length > 1) {
            dx2 = enemySnake[0].x - enemySnake[1].x;
            dy2 = enemySnake[0].y - enemySnake[1].y;
        }
        
        poisonTimer2 = setTimeout(() => deactivatePoisonEffect(2), POISON_DURATION);
    }
}

// Desativa o Efeito de Veneno
function deactivatePoisonEffect(playerIdx) {
    const container = document.getElementById('game-container');

    if (playerIdx === 1) {
        isPoisoned1 = false;
        container.classList.remove('poisoned-p1');
        poisonTimerElement.classList.add('hidden');
        clearTimeout(poisonTimer1);
    } else if (playerIdx === 2) {
        isPoisoned2 = false;
        container.classList.remove('poisoned-p2');
        poisonTimerElementP2.classList.add('hidden');
        clearTimeout(poisonTimer2);
    }
}

// Controle do Teclado
document.addEventListener('keydown', (e) => {
    // Permite iniciar o jogo com as setas
    if (!isGameRunning && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        startGame();
    }

    if (!isGameRunning || isPaused) return;
    if (changingDirection) return;

    let key = e.key;
    
    // Se estiver envenenado, inverte os controles!
    // Se estiver envenenado, inverte os controles!
    // P1 Controls Logic
    let processedKeyP1 = key;
    if (isPoisoned1) {
       const keyMap = {
            'ArrowUp': 'ArrowDown',
            'ArrowDown': 'ArrowUp',
            'ArrowLeft': 'ArrowRight',
            'ArrowRight': 'ArrowLeft'
        };
        if (keyMap[key]) processedKeyP1 = keyMap[key];
    }
    
    // P2 Controls Logic (WASD)
    let processedKeyP2 = key;
    if (isPoisoned2) {
       // Mapeamento de inversão para WASD
       const keyMapP2 = {
           'w': 's', 'W': 'S',
           's': 'w', 'S': 'W',
           'a': 'd', 'A': 'D',
           'd': 'a', 'D': 'A'
       };
       if (keyMapP2[key]) processedKeyP2 = keyMapP2[key];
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

    // Switch usando processKeyP1 para setas e processKeyP2 para WASD
    switch (key) { // O switch original usa 'key', vamos checar condicionalmente
        // --- Player 1 ---
        case 'ArrowUp': 
        case 'ArrowDown':
        case 'ArrowLeft':
        case 'ArrowRight':
             handleP1Input(processedKeyP1); 
             break;

        // --- Player 2 (WASD) ---
        case 'w': case 'W':
        case 's': case 'S':
        case 'a': case 'A':
        case 'd': case 'D':
             handleP2Input(processedKeyP2);
             break;
    }
});

function handleP1Input(key) {
    const goingUp = dy === -1;
    const goingDown = dy === 1;
    const goingRight = dx === 1;
    const goingLeft = dx === -1;

    switch (key) {
        case 'ArrowUp':
            if (!goingDown && !changingDirection) { dx = 0; dy = -1; changingDirection = true; } break;
        case 'ArrowDown':
            if (!goingUp && !changingDirection) { dx = 0; dy = 1; changingDirection = true; } break;
        case 'ArrowLeft':
            if (!goingRight && !changingDirection) { dx = -1; dy = 0; changingDirection = true; } break;
        case 'ArrowRight':
            if (!goingLeft && !changingDirection) { dx = 1; dy = 0; changingDirection = true; } break;
    }
}

function handleP2Input(key) {
    const p2GoingUp = dy2 === -1;
    const p2GoingDown = dy2 === 1;
    const p2GoingRight = dx2 === 1;
    const p2GoingLeft = dx2 === -1;

    switch (key) {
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
}


startBtn.addEventListener('click', startGame);
pauseBtn.addEventListener('click', pauseGame);
resetBtn.addEventListener('click', resetGame);
modeBtn.addEventListener('click', () => {
    // Ciclo: PVE -> PVP -> SOLO -> PVE
    if (gameMode === 'pve') gameMode = 'pvp';
    else if (gameMode === 'pvp') gameMode = 'solo';
    else gameMode = 'pve';
    
    let text = "Modo: Contra IA";
    if (gameMode === 'pvp') text = "Modo: 2 Jogadores (PvP)";
    if (gameMode === 'solo') text = "Modo: Solo";
    
    modeBtn.innerText = text;
    resetGame();
});

// Efeitos de Velocidade
function activateSpeedEffect() {
    clearTimeout(speedTimer);
    isSpeedBoosted = true;
    currentMoveInterval = FAST_SPEED;
    
    // Timer para desativar após 5 segundos
    speedTimer = setTimeout(deactivateSpeedEffect, 5000);
}

function deactivateSpeedEffect() {
    isSpeedBoosted = false;
    currentMoveInterval = NORMAL_SPEED;
    clearTimeout(speedTimer);
}

// Inicializa o jogo ao carregar
initGame();
