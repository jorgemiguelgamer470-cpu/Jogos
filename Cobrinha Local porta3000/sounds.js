class SoundManager {
    constructor() {
        this.ctx = null;
        this.initialized = false;
    }

    init() {
        if (this.initialized) return;
        
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioContext();
            this.initialized = true;
            this.ctx.resume(); // Ensure context is running (browser policy)
        } catch (e) {
            console.error('Web Audio API not supported:', e);
        }
    }

    // Helper genérico para tocar tom
    playTone(freq, type, duration, startTime = 0) {
        if (!this.initialized || !this.ctx) return;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime + startTime);
        
        // Envelope simples (fade out)
        gain.gain.setValueAtTime(0.1, this.ctx.currentTime + startTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + startTime + duration);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(this.ctx.currentTime + startTime);
        osc.stop(this.ctx.currentTime + startTime + duration);
    }

    playEat() {
        // 'Coin' sound: rápido, agudo
        // Sequence: High -> Higher
        this.playTone(600, 'square', 0.1, 0);
        this.playTone(900, 'square', 0.1, 0.1);
    }

    playPoison() {
        // 'Bad' sound: baixo, sawtooth
        this.playTone(150, 'sawtooth', 0.3);
        this.playTone(100, 'sawtooth', 0.3, 0.1);
    }

    playSpeed() {
        // 'Powerup': Arpeggio rápido
        this.playTone(400, 'triangle', 0.1, 0);
        this.playTone(600, 'triangle', 0.1, 0.1);
        this.playTone(800, 'triangle', 0.1, 0.2);
        this.playTone(1200, 'square', 0.2, 0.3);
    }

    playGameOver() {
        // 'Crash': Ruído branco (explosão/batida)
        if (!this.initialized || !this.ctx) return;

        const bufferSize = this.ctx.sampleRate * 0.5; // 0.5 segundos de duração
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);

        // Gera ruído branco
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const gain = this.ctx.createGain();
        
        // Envelope de volume (Explosão: alto no começo, cai rápido)
        gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.5);

        noise.connect(gain);
        gain.connect(this.ctx.destination);

        noise.start();
    }
}

// Exporta instância global
const sounds = new SoundManager();
