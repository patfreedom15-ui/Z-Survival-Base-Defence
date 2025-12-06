import React, { useEffect, useRef, useState } from 'react';
import { getDayNarrative } from './services/geminiService';
import { 
  GameState, 
  Player, 
  ResourceNode, 
  Entity, 
  Vector2, 
  Decoration,
  Weapon,
  BuildDefinition,
  EntityType,
  Zombie,
  Animal,
  Building,
  WeatherType,
  Tornado,
  GameEventType,
  GameMode,
  ViewState,
  NightEventType,
  SlotType,
  SeedType,
  BuffType
} from './types';

// Constants
const WORLD_SIZE = 3500;
const PLAYER_SPEED = 2.5; 
const DAY_LENGTH = 18000; 
const NIGHT_START = 0.6;

// Needs Decay per frame:
const HUNGER_DECAY = 60 / 18000;
const THIRST_DECAY = 28 / 18000;

interface SeedData {
    name: string;
    icon: string;
    cost: number;
    waterRate: number;
    growthSpeed: number;
    hungerRestore: number;
    hydrationRestore?: number;
    buff?: { type: BuffType, duration: number, label: string, desc: string };
    desc: string;
}

// 100 units of water / 18000 frames = ~0.0055 per frame to last exactly 1 day.
const BASE_WATER_RATE = 0.0055;

const SEEDS: Record<SeedType, SeedData> = {
    // TIER 1 - Basic
    wheat: { name: 'Blé', icon: '🌾', cost: 10, waterRate: BASE_WATER_RATE, growthSpeed: 0.05, hungerRestore: 15, desc: "Culture de base." },
    potato: { name: 'Patate', icon: '🥔', cost: 20, waterRate: BASE_WATER_RATE, growthSpeed: 0.04, hungerRestore: 25, desc: "Très nourrissant." },
    corn: { name: 'Maïs', icon: '🌽', cost: 30, waterRate: BASE_WATER_RATE * 1.2, growthSpeed: 0.04, hungerRestore: 20, buff: { type: 'defense', duration: 1800, label: 'Peau Dure', desc: "Réduit les dégâts reçus." }, desc: "Donne un peu de défense." },
    
    // TIER 2 - Utility
    carrot: { name: 'Carotte', icon: '🥕', cost: 40, waterRate: BASE_WATER_RATE * 1.1, growthSpeed: 0.03, hungerRestore: 15, buff: { type: 'light', duration: 5400, label: 'Vision Nocturne', desc: "Augmente le rayon de lumière." }, desc: "Améliore la vision la nuit." },
    tomato: { name: 'Tomate', icon: '🍅', cost: 45, waterRate: BASE_WATER_RATE * 1.5, growthSpeed: 0.03, hungerRestore: 15, hydrationRestore: 10, buff: { type: 'regen', duration: 1200, label: 'Vitamine C', desc: "Régénère la vie lentement." }, desc: "Soin léger et hydratation." },
    melon: { name: 'Melon', icon: '🍉', cost: 50, waterRate: BASE_WATER_RATE * 2, growthSpeed: 0.03, hungerRestore: 20, hydrationRestore: 40, desc: "Excellent pour la soif." },
    
    // TIER 3 - Combat
    chili: { name: 'Piment', icon: '🌶️', cost: 80, waterRate: BASE_WATER_RATE, growthSpeed: 0.02, hungerRestore: 10, buff: { type: 'speed', duration: 3600, label: 'Hyperactif', desc: "Courir très vite." }, desc: "Boost de vitesse important." },
    pumpkin: { name: 'Citrouille', icon: '🎃', cost: 90, waterRate: BASE_WATER_RATE * 1.5, growthSpeed: 0.02, hungerRestore: 30, buff: { type: 'defense', duration: 3600, label: 'Blindage', desc: "Grosse résistance." }, desc: "Forte défense." },
    garlic: { name: 'Ail', icon: '🧄', cost: 100, waterRate: BASE_WATER_RATE, growthSpeed: 0.02, hungerRestore: 5, buff: { type: 'damage', duration: 3600, label: 'Force Vampirique', desc: "Augmente les dégâts." }, desc: "Dégâts augmentés." },
    
    // TIER 4 - Advanced
    blueberry: { name: 'Baies Bleues', icon: '🫐', cost: 150, waterRate: BASE_WATER_RATE, growthSpeed: 0.05, hungerRestore: 15, hydrationRestore: 15, buff: { type: 'regen', duration: 2400, label: 'Antioxydant', desc: "Régénération modérée." }, desc: "Équilibré et rapide à pousser." },
    coffee: { name: 'Grain Café', icon: '☕', cost: 200, waterRate: BASE_WATER_RATE * 0.8, growthSpeed: 0.015, hungerRestore: 5, hydrationRestore: -5, buff: { type: 'speed', duration: 7200, label: 'Caféine', desc: "Vitesse extrême longue durée." }, desc: "Vitesse max, déshydrate légèrement." },
    mint: { name: 'Menthe', icon: '🌿', cost: 120, waterRate: BASE_WATER_RATE * 2.5, growthSpeed: 0.06, hungerRestore: 2, hydrationRestore: 50, desc: "Rafraîchissant, stop la soif." },
    
    // TIER 5 - Ultimate
    lavender: { name: 'Lavande', icon: '🪻', cost: 300, waterRate: BASE_WATER_RATE, growthSpeed: 0.02, hungerRestore: 5, buff: { type: 'regen', duration: 5000, label: 'Soin Pur', desc: "Régénération rapide et longue." }, desc: "Soin ultime." },
    golden_root: { name: 'Racine Dorée', icon: '🌟', cost: 800, waterRate: BASE_WATER_RATE, growthSpeed: 0.01, hungerRestore: 100, hydrationRestore: 100, buff: { type: 'damage', duration: 5000, label: 'PUISSANCE DIVINE', desc: "Domination totale." }, desc: "Restaure tout + Buff Dégâts." }
};

// --- SOUND MANAGER ---
class SoundManager {
    ctx: AudioContext | null = null;
    osc: OscillatorNode | null = null;
    gain: GainNode | null = null;
    lfo: OscillatorNode | null = null;
    currentTheme: 'day' | 'night' | 'blood_moon' | 'full_moon' | 'menu' = 'menu';

    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        }
    }

    playTheme(theme: 'day' | 'night' | 'blood_moon' | 'full_moon' | 'menu') {
        if (this.currentTheme === theme && this.osc) return;
        this.stop();
        this.init();
        if (!this.ctx) return;
        this.currentTheme = theme;

        this.osc = this.ctx.createOscillator();
        this.lfo = this.ctx.createOscillator();
        this.gain = this.ctx.createGain();
        const masterGain = this.ctx.createGain();

        // Softer volumes (Reduced by ~50%)
        if (theme === 'menu') {
             this.osc.type = 'sine';
             this.osc.frequency.setValueAtTime(110, this.ctx.currentTime); 
             this.lfo.frequency.setValueAtTime(0.5, this.ctx.currentTime);
             masterGain.gain.setValueAtTime(0.05, this.ctx.currentTime);
        } else if (theme === 'day') {
             this.osc.type = 'triangle';
             this.osc.frequency.setValueAtTime(220, this.ctx.currentTime);
             this.lfo.frequency.setValueAtTime(0.1, this.ctx.currentTime);
             masterGain.gain.setValueAtTime(0.02, this.ctx.currentTime);
        } else if (theme === 'night') {
             this.osc.type = 'sawtooth';
             this.osc.frequency.setValueAtTime(55, this.ctx.currentTime);
             this.lfo.frequency.setValueAtTime(0.2, this.ctx.currentTime);
             masterGain.gain.setValueAtTime(0.03, this.ctx.currentTime);
        } else if (theme === 'blood_moon') {
             this.osc.type = 'sawtooth';
             this.osc.frequency.setValueAtTime(40, this.ctx.currentTime);
             this.lfo.type = 'square';
             this.lfo.frequency.setValueAtTime(4, this.ctx.currentTime);
             masterGain.gain.setValueAtTime(0.04, this.ctx.currentTime);
        } else if (theme === 'full_moon') {
             this.osc.type = 'sine';
             this.osc.frequency.setValueAtTime(330, this.ctx.currentTime);
             this.lfo.frequency.setValueAtTime(2, this.ctx.currentTime);
             masterGain.gain.setValueAtTime(0.03, this.ctx.currentTime);
        }

        this.lfo.connect(this.gain.gain);
        this.osc.connect(this.gain);
        this.gain.connect(masterGain);
        masterGain.connect(this.ctx.destination);

        this.osc.start();
        this.lfo.start();
    }

    stop() {
        if (this.osc) { this.osc.stop(); this.osc.disconnect(); }
        if (this.lfo) { this.lfo.stop(); this.lfo.disconnect(); }
        this.osc = null;
        this.lfo = null;
    }

    playSfx(type: 'shoot' | 'hit' | 'werewolf_howl') {
        if (!this.ctx) return;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.connect(g);
        g.connect(this.ctx.destination);

        const now = this.ctx.currentTime;
        if (type === 'shoot') {
            o.type = 'square';
            o.frequency.setValueAtTime(800, now);
            o.frequency.exponentialRampToValueAtTime(100, now + 0.1);
            g.gain.setValueAtTime(0.05, now); // Softer SFX
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
            o.start(now);
            o.stop(now + 0.1);
        } else if (type === 'hit') {
            o.type = 'sawtooth';
            o.frequency.setValueAtTime(200, now);
            o.frequency.exponentialRampToValueAtTime(50, now + 0.2);
            g.gain.setValueAtTime(0.1, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
            o.start(now);
            o.stop(now + 0.2);
        } else if (type === 'werewolf_howl') {
            o.type = 'triangle';
            o.frequency.setValueAtTime(300, now);
            o.frequency.linearRampToValueAtTime(600, now + 0.5);
            o.frequency.linearRampToValueAtTime(400, now + 1.5);
            g.gain.setValueAtTime(0, now);
            g.gain.linearRampToValueAtTime(0.1, now + 0.5);
            g.gain.linearRampToValueAtTime(0, now + 1.5);
            o.start(now);
            o.stop(now + 1.5);
        }
    }
}

const soundManager = new SoundManager();

const WEAPONS: Record<string, Weapon> = {
    pistol: { type: 'pistol', name: 'Pistolet', damage: 15, cooldown: 25, speed: 12, range: 400, color: '#FCD34D', spread: 0.1, count: 1, level: 1 },
    shotgun: { type: 'shotgun', name: 'Fusil à Pompe', damage: 12, cooldown: 50, speed: 10, range: 250, color: '#EF4444', spread: 0.4, count: 5, level: 1 },
    smg: { type: 'smg', name: 'Mitraillette', damage: 8, cooldown: 6, speed: 14, range: 350, color: '#60A5FA', spread: 0.2, count: 1, level: 1 },
    sniper: { type: 'sniper', name: 'Sniper', damage: 80, cooldown: 90, speed: 25, range: 800, color: '#A78BFA', spread: 0, count: 1, level: 1 },
};

const BUILDINGS: BuildDefinition[] = [
    { type: 'farm_plot', name: 'Champ', cost: { wood: 10, stone: 0 }, icon: '🟫', desc: 'Max 4. Sol fertile.' },
    { type: 'marmite', name: 'Marmite', cost: { wood: 20, stone: 20 }, icon: '🍲', desc: 'Bouillir l\'eau sale.' },
    { type: 'wall_wood', name: 'Mur Bois', cost: { wood: 10, stone: 0 }, icon: '🪵', desc: 'Faible (100 PV)' },
    { type: 'wall_stone', name: 'Mur Pierre', cost: { wood: 5, stone: 15 }, icon: '🧱', desc: 'Moyen (500 PV)' },
    { type: 'wall_iron', name: 'Mur Fer', cost: { wood: 20, stone: 50 }, icon: '🛡️', desc: 'Fort (1500 PV)' },
    { type: 'wall_obsidian', name: 'Mur Obsidienne', cost: { wood: 50, stone: 100, rare_ore: 1 }, icon: '⬛', desc: 'Ultime (4000 PV)' },
    { type: 'door_wood', name: 'Porte Bois', cost: { wood: 15, stone: 0 }, icon: '🚪', desc: 'Laisse passer le joueur' },
    { type: 'door_iron', name: 'Porte Fer', cost: { wood: 10, stone: 30 }, icon: '⛓️', desc: 'Porte renforcée' },
    { type: 'spikes_iron', name: 'Piques en Fer', cost: { wood: 10, stone: 20 }, icon: '🔪', desc: 'Gros dégâts aux ennemis' },
    { type: 'turret_basic', name: 'Tourelle', cost: { wood: 40, stone: 10 }, icon: '🔫', desc: 'Tir Automatique' },
    { type: 'turret_flame', name: 'Lance-Flammes', cost: { wood: 50, stone: 50 }, icon: '🔥', desc: 'Courte portée' },
    { type: 'lamp', name: 'Lumière', cost: { wood: 10, stone: 5 }, icon: '💡', desc: 'Lumière la nuit' },
];

const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const joystickRef = useRef<{ active: boolean; origin: Vector2; current: Vector2 }>({ active: false, origin: {x:0, y:0}, current: {x:0, y:0} });

  const [view, setView] = useState<ViewState>('menu');

  const [uiState, setUiState] = useState<{
    wood: number; stone: number; food: number; money: number; rare_ore: number; wool: number;
    health: number; maxHealth: number; hunger: number; thirst: number;
    canteen: Player['canteen']; statusEffects: string[];
    day: number; timeLeft: number; isNight: boolean;
    weather: WeatherType; forecast: WeatherType;
    activeEvent: GameEventType; hasFurCoat: boolean;
    narrative: string; gameOver: boolean;
    buildMenuOpen: boolean; shopOpen: boolean; shopTab: 'general' | 'seeds';
    selectedBuild: BuildDefinition | null;
    activeSlotIndex: number; 
    gameMode: GameMode;
    devPanelOpen: boolean;
    nightEvent: NightEventType;
    waterWarningShown: boolean;
    deleteMode: boolean;
    seedBag: Player['seedBag'];
    selectedSeed: SeedType | null;
    inspectingProduce: SeedType | null;
  }>({
    wood: 0, stone: 0, food: 0, money: 0, rare_ore: 0, wool: 0,
    health: 100, maxHealth: 100, hunger: 100, thirst: 100,
    canteen: { current: 2, max: 5, isDirty: false }, statusEffects: [],
    day: 1, timeLeft: 0, isNight: false,
    weather: 'sun', forecast: 'sun', activeEvent: 'none', hasFurCoat: false,
    narrative: "Initialisation...", gameOver: false,
    buildMenuOpen: false, shopOpen: false, shopTab: 'general',
    selectedBuild: null, activeSlotIndex: -1,
    gameMode: 'normal', devPanelOpen: false, nightEvent: 'none',
    waterWarningShown: false,
    deleteMode: false,
    seedBag: { seeds: {} as any, produce: {} as any },
    selectedSeed: 'wheat',
    inspectingProduce: null
  });

  const gameState = useRef<GameState>({
    mode: 'normal',
    player: {
      id: 'player', type: 'player', pos: { x: WORLD_SIZE/2, y: WORLD_SIZE/2 }, size: 15, color: '#FFFFFF',
      health: 100, maxHealth: 100, hunger: 100, thirst: 100, money: 0, hasFurCoat: false,
      inventory: { wood: 0, stone: 0, iron: 0, food: 100, rare_ore: 0, wool: 0 },
      seedBag: { seeds: {} as any, produce: {} as any },
      canteen: { current: 2, max: 5, isDirty: false },
      statusEffects: [], activeBuffs: [],
      stats: { damageMult: 1, maxHpMult: 1, speedMult: 1 },
      weapons: [WEAPONS.pistol], currentWeaponIndex: -1, weaponCooldown: 0, stunTimer: 0
    },
    zombies: [], animals: [], resources: [], buildings: [], bullets: [], particles: [], decorations: [], loot: [], tornados: [], waterTiles: [],
    day: 1, timeOfDay: 0.2, isNight: false, nightEvent: 'none',
    weather: 'sun', weatherTimer: 0, forecast: 'sun', activeEvent: 'none', eventTimer: 0, score: 0, narrative: '',
    gameOver: false,
  });

  const keys = useRef<{ [key: string]: boolean }>({});
  const mousePos = useRef<Vector2>({ x: 0, y: 0 });

  const getCameraOffset = (): Vector2 => {
    const player = gameState.current.player;
    return {
      x: player.pos.x - window.innerWidth / 2,
      y: player.pos.y - window.innerHeight / 2
    };
  };

  const spawnParticle = (pos: Vector2, color: string, count: number = 5, speedMod: number = 1) => {
    for(let i=0; i<count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 3 * speedMod;
        gameState.current.particles.push({
            id: Math.random().toString(), type: 'particle', pos: { ...pos }, size: Math.random() * 3 + 1,
            color: color, health: 1, maxHealth: 1, velocity: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
            lifeTime: 30 + Math.random() * 20, alpha: 1
        });
    }
  };

  const spawnLoot = (pos: Vector2, type: 'food' | 'money' | 'rare_ore' | 'wool', amount: number) => {
      gameState.current.loot.push({
          id: `loot-${Date.now()}-${Math.random()}`,
          type: 'loot', resourceType: type, amount,
          pos: { ...pos }, size: 12, color: type === 'food' ? '#F87171' : (type === 'money' ? '#FBBF24' : (type === 'wool' ? '#E5E7EB' : '#8B5CF6')),
          health: 1, maxHealth: 1, lifeTime: 5000
      });
  };

  const triggerNarrative = async (day: number, isNight: boolean) => {
    const health = gameState.current.player.health;
    const baseStatus = gameState.current.buildings.length > 5 ? "Fortifiée" : "Vulnérable";
    const text = await getDayNarrative(day, isNight, health, baseStatus);
    setUiState(prev => ({ ...prev, narrative: text }));
  };

  const initWorld = (mode: GameMode) => {
    const res: ResourceNode[] = [];
    const decos: Decoration[] = [];
    const anims: Animal[] = [];
    const water: Entity[] = [];
    
    let riverPos = { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE };
    let riverAngle = Math.random() * Math.PI * 2;
    for(let i=0; i<300; i++) {
        water.push({
            id: `water-${i}`, type: 'water_tile', pos: { ...riverPos }, size: 30 + Math.random()*15, color: '#3B82F6',
            health: 1, maxHealth: 1
        });
        riverPos.x += Math.cos(riverAngle) * 20;
        riverPos.y += Math.sin(riverAngle) * 20;
        riverAngle += (Math.random() - 0.5) * 0.5;
        if(riverPos.x < 0 || riverPos.x > WORLD_SIZE) riverAngle = Math.PI - riverAngle;
        if(riverPos.y < 0 || riverPos.y > WORLD_SIZE) riverAngle = -riverAngle;
    }

    for (let i = 0; i < 800; i++) {
        decos.push({
            id: `grass-${i}`, type: Math.random() > 0.9 ? 'flower' : 'grass',
            pos: { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE },
            size: Math.random() * 4 + 2,
            color: Math.random() > 0.9 ? (Math.random() > 0.5 ? '#FBBF24' : '#F472B6') : '#10B981'
        });
    }
    for (let i = 0; i < 150; i++) {
      res.push({
        id: `tree-${i}`, type: 'tree', pos: { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE },
        size: 35, color: '#059669', health: 50, maxHealth: 50, resourceAmount: 20, details: Math.random()
      });
    }
    for (let i = 0; i < 80; i++) {
      res.push({
        id: `rock-${i}`, type: 'rock', pos: { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE },
        size: 25, color: '#57534E', health: 80, maxHealth: 80, resourceAmount: 20
      });
    }

    for (let i = 0; i < 30; i++) {
        const isSheep = Math.random() > 0.6;
        anims.push({
            id: `anim-${i}`, type: 'animal', variant: isSheep ? 'sheep' : 'cow',
            pos: { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE },
            size: isSheep ? 14 : 18, color: isSheep ? '#E5E7EB' : '#78350F', health: 30, maxHealth: 30,
            moveTimer: 0, targetPos: {x:0, y:0}
        });
    }

    const startInventory = mode === 'dev' 
        ? { wood: 9999, stone: 9999, iron: 9999, food: 9999, rare_ore: 9999, wool: 9999 }
        : { wood: 50, stone: 20, iron: 0, food: 50, rare_ore: 0, wool: 0 };
    
    const startMoney = mode === 'dev' ? 99999 : 0;
    
    // Initialize all seed keys to 0
    const initialSeeds: any = {};
    const initialProduce: any = {};
    Object.keys(SEEDS).forEach(key => {
        initialSeeds[key] = 0;
        initialProduce[key] = 0;
    });
    
    if (mode === 'dev') {
        Object.keys(SEEDS).forEach(key => {
            initialSeeds[key] = 99;
            initialProduce[key] = 99;
        });
    } else {
        initialSeeds['wheat'] = 2; // Start with 2 wheat
    }

    const startSeeds: Player['seedBag'] = { seeds: initialSeeds, produce: initialProduce };

    gameState.current = {
      mode: mode,
      player: {
        ...gameState.current.player,
        pos: { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2 },
        health: 100, maxHealth: 100, hunger: 100, thirst: 100, money: startMoney, hasFurCoat: false,
        inventory: startInventory,
        seedBag: startSeeds,
        canteen: { current: 2, max: 5, isDirty: false }, statusEffects: [], activeBuffs: [],
        stats: { damageMult: 1, maxHpMult: 1, speedMult: 1 },
        weapons: [WEAPONS.pistol], currentWeaponIndex: -1, weaponCooldown: 0, stunTimer: 0
      },
      resources: res, decorations: decos, animals: anims, waterTiles: water,
      zombies: [], buildings: [], bullets: [], particles: [], loot: [], tornados: [],
      day: 1, timeOfDay: 0.2, isNight: false, nightEvent: 'none',
      weather: 'sun', forecast: 'sun', weatherTimer: 5000, activeEvent: 'none', eventTimer: 0, score: 0, narrative: '',
      gameOver: false,
    };
    
    setUiState(prev => ({ 
        ...prev, gameOver: false, 
        wood: startInventory.wood, stone: startInventory.stone, food: startInventory.food, money: startMoney, 
        rare_ore: startInventory.rare_ore, wool: startInventory.wool, 
        hasFurCoat: false, health: 100, day: 1, 
        activeSlotIndex: -1, selectedBuild: null, statusEffects: [], gameMode: mode, nightEvent: 'none', waterWarningShown: false, deleteMode: false,
        seedBag: startSeeds, selectedSeed: 'wheat', inspectingProduce: null
    }));
    triggerNarrative(1, false);
  };

  const spawnMeteorite = () => {
      const pos = { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE };
      spawnParticle(pos, '#F97316', 50, 2); 
      spawnParticle(pos, '#7C3AED', 20, 1.5); 
      
      [gameState.current.player, ...gameState.current.zombies, ...gameState.current.buildings, ...gameState.current.resources].forEach(e => {
          if (Math.hypot(e.pos.x - pos.x, e.pos.y - pos.y) < 150) {
              e.health -= 200;
          }
      });

      gameState.current.resources.push({
          id: `meteor-${Date.now()}`, type: 'meteorite_rock',
          pos, size: 30, color: '#4C1D95', health: 200, maxHealth: 200,
          resourceAmount: 1 
      });
      setUiState(p => ({...p, narrative: "UNE MÉTÉORITE S'EST ÉCRASÉE !"}));
  };

  const triggerDailyEvent = (forcedEvent?: GameEventType) => {
      const state = gameState.current;
      
      if (!forcedEvent && Math.random() > 0.5) {
          state.activeEvent = 'none';
          state.eventTimer = 0;
          return;
      }

      let evt: GameEventType = 'none';
      if (forcedEvent) {
          evt = forcedEvent;
      } else {
          let events: GameEventType[] = ['flu', 'mold', 'pests', 'thieves', 'infection', 'fertility', 'abundance', 'cache', 'adrenaline'];
          if (state.mode === 'hardcore') {
              events = ['flu', 'flu', 'mold', 'mold', 'pests', 'thieves', 'infection', 'infection', 'fertility', 'cache'];
          }
          evt = events[Math.floor(Math.random() * events.length)];
      }
      state.activeEvent = evt;
      let duration = 3600; 

      let msg = "";
      switch(evt) {
          case 'flu': msg = "Événement: GRIPPE. Vous êtes plus lent."; duration = DAY_LENGTH; break;
          case 'mold': 
              msg = "Événement: MOISISSURE. 50% de la nourriture perdue."; 
              state.player.inventory.food = Math.floor(state.player.inventory.food * 0.5); 
              duration = 300; 
              break;
          case 'pests': 
              msg = "Événement: NUISIBLES. Les cultures sont dévorées."; 
              state.buildings.forEach(b => { if(b.type === 'farm_plot') b.growth = 0; }); 
              duration = 300;
              break;
          case 'thieves': 
              msg = "Événement: VOLEURS. -30% Argent et Bois."; 
              state.player.money = Math.floor(state.player.money * 0.7); 
              state.player.inventory.wood = Math.floor(state.player.inventory.wood * 0.7); 
              duration = 300;
              break;
          case 'infection': msg = "Événement: INFECTION. PV Max réduits temporairement."; duration = DAY_LENGTH; break;
          case 'fertility': 
              msg = "Événement: FERTILITÉ. Les cultures ont poussé !"; 
              state.buildings.forEach(b => { if(b.type === 'farm_plot' && b.currentSeed && !b.isDead) b.growth = 100; }); 
              duration = 300;
              break;
          case 'abundance': 
              msg = "Événement: ABONDANCE. Des animaux apparaissent !";
              for(let i=0; i<10; i++) {
                const isSheep = Math.random() > 0.5;
                state.animals.push({
                    id: `evt-anim-${Date.now()}-${i}`, type: 'animal', variant: isSheep ? 'sheep' : 'cow',
                    pos: { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE },
                    size: isSheep ? 14 : 18, color: isSheep ? '#E5E7EB' : '#78350F', health: 30, maxHealth: 30, moveTimer: 0, targetPos: {x:0,y:0}
                });
              }
              duration = 3600; 
              break;
          case 'cache': 
              msg = "Événement: CACHE TROUVÉE. +50 Bois/Pierre/Fer."; 
              state.player.inventory.wood += 50; state.player.inventory.stone += 50; state.player.inventory.iron += 50; 
              duration = 3600;
              break;
          case 'adrenaline': msg = "Événement: ADRÉNALINE. Vitesse augmentée !"; duration = 3600; break;
      }
      state.eventTimer = duration;
      setUiState(p => ({...p, narrative: msg}));
  };

  const eatProduce = (type: SeedType) => {
      const state = gameState.current;
      if (state.player.seedBag.produce[type] > 0) {
          state.player.seedBag.produce[type]--;
          const data = SEEDS[type];
          
          state.player.hunger = Math.min(100, state.player.hunger + data.hungerRestore);
          if (data.hydrationRestore) {
              state.player.thirst = Math.min(100, state.player.thirst + data.hydrationRestore);
          }
          if (data.buff) {
              state.player.activeBuffs.push({ type: data.buff.type, timer: data.buff.duration });
          }
          
          setUiState(p => ({
              ...p, 
              seedBag: {...state.player.seedBag}, 
              hunger: state.player.hunger, 
              thirst: state.player.thirst,
              inspectingProduce: null // Close menu
          }));
          soundManager.playSfx('hit');
      }
  };

  const buyUpgrade = (type: 'damage' | 'health' | 'fur_coat' | 'weapon_level') => {
      const state = gameState.current;
      if (type === 'damage' && state.player.money >= 200) {
          state.player.money -= 200;
          state.player.stats.damageMult += 0.2;
      } else if (type === 'health' && state.player.money >= 200) {
          state.player.money -= 200;
          state.player.maxHealth += 50;
          state.player.health += 50;
      } else if (type === 'fur_coat' && state.player.money >= 200 && state.player.inventory.wool >= 5 && !state.player.hasFurCoat) {
          state.player.money -= 200;
          state.player.inventory.wool -= 5;
          state.player.hasFurCoat = true;
      } else if (type === 'weapon_level' && state.player.money >= 1000 && state.player.inventory.rare_ore >= 2) {
          state.player.money -= 1000;
          state.player.inventory.rare_ore -= 2;
          state.player.weapons.forEach(w => {
              w.damage *= 1.5;
              w.level++;
          });
      }
      setUiState(p => ({
          ...p, 
          money: state.player.money, 
          maxHealth: state.player.maxHealth, 
          health: state.player.health,
          hasFurCoat: state.player.hasFurCoat,
          wool: state.player.inventory.wool,
          rare_ore: state.player.inventory.rare_ore
      }));
  };

  const buySeed = (type: SeedType) => {
      const state = gameState.current;
      const cost = SEEDS[type].cost;
      if (state.player.money >= cost) {
          state.player.money -= cost;
          state.player.seedBag.seeds[type]++;
          setUiState(p => ({...p, money: state.player.money, seedBag: {...state.player.seedBag}}));
      }
  };

  const handleInteract = () => {
      const state = gameState.current;
      const p = state.player;
      if (p.stunTimer > 0) return;

      // Harvesting Crops
      state.buildings.forEach(b => {
          if (b.type === 'farm_plot' && b.currentSeed && !b.isDead && (b.growth || 0) >= 100) {
               if (Math.hypot(p.pos.x - b.pos.x, p.pos.y - b.pos.y) < b.size + 40) {
                   state.player.seedBag.produce[b.currentSeed]++;
                   if (Math.random() < 0.7) state.player.seedBag.seeds[b.currentSeed]++;
                   b.currentSeed = undefined;
                   b.growth = 0;
                   b.water = 0;
                   setUiState(prev => ({...prev, seedBag: {...state.player.seedBag}}));
                   spawnParticle(b.pos, '#10B981', 10);
                   soundManager.playSfx('hit');
               }
          }
          if (b.type === 'marmite' && Math.hypot(p.pos.x - b.pos.x, p.pos.y - b.pos.y) < b.size + 40) {
              if (p.canteen.current > 0 && p.canteen.isDirty) {
                  p.canteen.isDirty = false;
                  setUiState(prev => ({ ...prev, canteen: p.canteen, narrative: "Eau bouillie et purifiée." }));
                  spawnParticle(b.pos, '#3B82F6', 10);
              }
          }
      });

      state.resources.forEach(res => {
        if (Math.hypot(p.pos.x - res.pos.x, p.pos.y - res.pos.y) < res.size + 40) {
            res.health -= 5 * p.stats.damageMult;
            spawnParticle(res.pos, res.type === 'meteorite_rock' ? '#8B5CF6' : '#FEF3C7', 2);
            if (res.health <= 0) {
                if (res.type === 'tree') p.inventory.wood += res.resourceAmount;
                if (res.type === 'rock') p.inventory.stone += res.resourceAmount;
                if (res.type === 'meteorite_rock') { p.inventory.rare_ore += 1; spawnLoot(res.pos, 'rare_ore', 1); }
            }
        }
      });
      state.resources = state.resources.filter(r => r.health > 0);

      state.animals.forEach(anim => {
          if (Math.hypot(p.pos.x - anim.pos.x, p.pos.y - anim.pos.y) < anim.size + 40) {
              anim.health -= 10 * p.stats.damageMult;
              spawnParticle(anim.pos, '#EF4444', 3);
          }
      });
  };

  const handleClickAction = () => {
    if (gameState.current.gameOver || uiState.buildMenuOpen || uiState.shopOpen) return;
    
    const state = gameState.current;
    const cam = getCameraOffset();
    const worldMouse = { x: mousePos.current.x + cam.x, y: mousePos.current.y + cam.y };

    if (uiState.deleteMode) {
        const idx = state.buildings.findIndex(b => Math.hypot(b.pos.x - worldMouse.x, b.pos.y - worldMouse.y) < b.size + 5);
        if (idx >= 0) {
            const b = state.buildings[idx];
            state.buildings.splice(idx, 1);
            spawnParticle(b.pos, '#EF4444', 10);
            const def = BUILDINGS.find(d => d.type === b.type);
            if (def) {
                state.player.inventory.wood += Math.floor(def.cost.wood * 0.5);
                state.player.inventory.stone += Math.floor(def.cost.stone * 0.5);
                if(def.cost.rare_ore) state.player.inventory.rare_ore += Math.floor(def.cost.rare_ore * 0.5);
                setUiState(p => ({...p, wood: state.player.inventory.wood, stone: state.player.inventory.stone, rare_ore: state.player.inventory.rare_ore}));
            }
            soundManager.playSfx('hit');
        }
        return;
    }

    if (uiState.selectedBuild) {
        const bDef = uiState.selectedBuild;
        if (state.player.inventory.wood >= bDef.cost.wood && state.player.inventory.stone >= bDef.cost.stone && (!bDef.cost.rare_ore || state.player.inventory.rare_ore >= bDef.cost.rare_ore)) {
            const gridX = Math.round(worldMouse.x / 40) * 40;
            const gridY = Math.round(worldMouse.y / 40) * 40;
            
            const tooClose = [...state.buildings, ...state.resources, ...state.zombies, state.player].some(e => Math.hypot(e.pos.x - gridX, e.pos.y - gridY) < e.size + 15);
            if (!tooClose) {
                state.player.inventory.wood -= bDef.cost.wood;
                state.player.inventory.stone -= bDef.cost.stone;
                if(bDef.cost.rare_ore) state.player.inventory.rare_ore -= bDef.cost.rare_ore;
                
                state.buildings.push({
                    id: `build-${Date.now()}`, type: bDef.type, pos: { x: gridX, y: gridY }, size: 20, color: '#9CA3AF', 
                    health: bDef.type.includes('wall') ? (bDef.type.includes('obsidian') ? 4000 : bDef.type.includes('iron') ? 1500 : bDef.type.includes('stone') ? 500 : 100) : 200, 
                    maxHealth: bDef.type.includes('wall') ? (bDef.type.includes('obsidian') ? 4000 : bDef.type.includes('iron') ? 1500 : bDef.type.includes('stone') ? 500 : 100) : 200,
                    resourceAmount: 0
                });
                
                spawnParticle({x: gridX, y: gridY}, '#FCD34D', 5);
                setUiState(p => ({...p, wood: state.player.inventory.wood, stone: state.player.inventory.stone, rare_ore: state.player.inventory.rare_ore}));
                soundManager.playSfx('hit');
            }
        }
        return;
    }

    if (uiState.selectedSeed) {
        const plot = state.buildings.find(b => b.type === 'farm_plot' && Math.hypot(b.pos.x - worldMouse.x, b.pos.y - worldMouse.y) < b.size);
        if (plot && !plot.currentSeed && !plot.isDead) {
             const count = state.player.seedBag.seeds[uiState.selectedSeed];
             if (count > 0 || state.mode === 'dev') {
                 if (state.mode !== 'dev') state.player.seedBag.seeds[uiState.selectedSeed]--;
                 plot.currentSeed = uiState.selectedSeed;
                 plot.growth = 0;
                 plot.water = 0;
                 setUiState(p => ({...p, seedBag: {...state.player.seedBag}}));
                 soundManager.playSfx('hit');
                 return;
             }
        }
    }

    if (state.player.currentWeaponIndex >= 0) {
        const weapon = state.player.weapons[state.player.currentWeaponIndex];
        if (state.player.weaponCooldown <= 0) {
            state.player.weaponCooldown = weapon.cooldown;
            const angle = Math.atan2(worldMouse.y - state.player.pos.y, worldMouse.x - state.player.pos.x);
            
            for(let i=0; i<weapon.count; i++) {
                const spread = (Math.random() - 0.5) * weapon.spread;
                const finalAngle = angle + spread;
                state.bullets.push({
                    id: `bullet-${Date.now()}-${i}`, type: 'bullet', 
                    pos: { ...state.player.pos }, 
                    size: 4, color: weapon.color, 
                    velocity: { x: Math.cos(finalAngle) * weapon.speed, y: Math.sin(finalAngle) * weapon.speed }, 
                    damage: weapon.damage * state.player.stats.damageMult, 
                    lifeTime: weapon.range / weapon.speed,
                    health: 1, maxHealth: 1
                });
            }
            soundManager.playSfx('shoot');
            const recoil = 2;
            state.player.pos.x -= Math.cos(angle) * recoil;
            state.player.pos.y -= Math.sin(angle) * recoil;
        }
    }
  };

  useEffect(() => {
    if (view === 'menu') {
        soundManager.playTheme('menu');
    } else if (view === 'game') {
        if (uiState.gameOver) {
            soundManager.stop();
        } else if (uiState.isNight) {
            if (uiState.nightEvent === 'blood_moon') soundManager.playTheme('blood_moon');
            else if (uiState.nightEvent === 'full_moon') soundManager.playTheme('full_moon');
            else soundManager.playTheme('night');
        } else {
            soundManager.playTheme('day');
        }
    }
  }, [view, uiState.isNight, uiState.nightEvent, uiState.gameOver]);

  useEffect(() => {
    if (view === 'game') {
        initWorld(uiState.gameMode);
    }
  }, [view]);

  useEffect(() => {
    if (view !== 'game') return;

    const handleKeyDown = (e: KeyboardEvent) => { 
        keys.current[e.code] = true; 
        if(e.code === 'KeyE') handleInteract(); 
        if(e.code === 'KeyB') setUiState(p => ({...p, buildMenuOpen: !p.buildMenuOpen, shopOpen: false}));
        if(e.code === 'KeyP') setUiState(p => ({...p, shopOpen: !p.shopOpen, buildMenuOpen: false}));
        if(e.code === 'KeyO' && gameState.current.mode === 'dev') setUiState(p => ({...p, devPanelOpen: !p.devPanelOpen}));
        
        const num = parseInt(e.key);
        if(!isNaN(num) && num > 0 && num <= 5) {
            handleSlotSelect(num - 1);
        }
    };
    const handleKeyUp = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    const handleMouseMove = (e: MouseEvent) => {
        if (!canvasRef.current) return;
        const rect = canvasRef.current.getBoundingClientRect();
        mousePos.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const handleMouseDown = () => { handleClickAction(); };
    
    const handleTouchStart = (e: TouchEvent) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.clientX < window.innerWidth * 0.4) {
                joystickRef.current = { active: true, origin: { x: t.clientX, y: t.clientY }, current: { x: t.clientX, y: t.clientY } };
            } else {
                mousePos.current = { x: t.clientX, y: t.clientY };
                handleClickAction();
            }
        }
    };
    const handleTouchMove = (e: TouchEvent) => {
        if (joystickRef.current.active) {
             for (let i = 0; i < e.changedTouches.length; i++) {
                 const t = e.changedTouches[i];
                 const dx = t.clientX - joystickRef.current.origin.x;
                 const dy = t.clientY - joystickRef.current.origin.y;
                 if (Math.hypot(dx, dy) < 200) joystickRef.current.current = { x: t.clientX, y: t.clientY };
             }
        }
    };
    const handleTouchEnd = (e: TouchEvent) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].clientX < window.innerWidth * 0.4) joystickRef.current.active = false;
        }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mousedown', handleMouseDown);
    const canvas = canvasRef.current;
    if(canvas) {
        canvas.addEventListener('touchstart', handleTouchStart, {passive: false});
        canvas.addEventListener('touchmove', handleTouchMove, {passive: false});
        canvas.addEventListener('touchend', handleTouchEnd);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDown);
      if(canvas) {
        canvas.removeEventListener('touchstart', handleTouchStart);
        canvas.removeEventListener('touchmove', handleTouchMove);
        canvas.removeEventListener('touchend', handleTouchEnd);
      }
    };
  }, [uiState.buildMenuOpen, uiState.selectedBuild, uiState.shopOpen, view, uiState.activeSlotIndex]);

  const update = () => {
    const state = gameState.current;
    
    state.timeOfDay += 1 / DAY_LENGTH;
    if (state.timeOfDay >= 1) {
      state.timeOfDay = 0;
      state.day += 1;
      triggerDailyEvent();
    }

    const wasNight = state.isNight;
    state.isNight = state.timeOfDay > NIGHT_START || state.timeOfDay < 0.2;
    
    if (state.isNight && !wasNight) {
        triggerNarrative(state.day, true);
        const roll = Math.random();
        if (roll < 0.05) state.nightEvent = 'full_moon';
        else if (roll < 0.10) state.nightEvent = 'blood_moon';
        else state.nightEvent = 'none';

        if(state.nightEvent === 'full_moon') setUiState(p => ({...p, narrative: "PLEINE LUNE : Les loups-garous rôdent..."}));
        if(state.nightEvent === 'blood_moon') setUiState(p => ({...p, narrative: "LUNE DE SANG : Les zombies sont enragés !"}));
        
        if (!['flu', 'infection'].includes(state.activeEvent)) {
             state.activeEvent = 'none';
        }
    }
    
    if (!state.isNight && wasNight) {
        state.nightEvent = 'none';
        triggerNarrative(state.day, false);
    }

    if (state.eventTimer > 0) {
        state.eventTimer--;
        if (state.eventTimer <= 0) {
            state.activeEvent = 'none';
        }
    }

    state.weatherTimer--;
    const prevWeather = state.weather;
    if (state.weatherTimer <= 0) {
        state.weather = state.forecast;
        const r = Math.random();
        if (r < 0.2) state.forecast = 'rain';
        else if (r < 0.25) state.forecast = 'snow';
        else if (r < 0.3) state.forecast = 'storm'; 
        else if (r < 0.35) state.forecast = 'drought';
        else state.forecast = 'sun';
        state.weatherTimer = 4000;
        setUiState(p => ({...p, narrative: `Météo : ${state.weather.toUpperCase()}`}));
    }

    if (prevWeather === 'snow' && state.weather !== 'snow' && state.player.hasFurCoat) {
        state.player.hasFurCoat = false;
        setUiState(p => ({...p, hasFurCoat: false, narrative: "L'hiver est fini, votre manteau est usé et se brise."}));
    }

    // Buffs Logic
    state.player.stats.speedMult = 1;
    state.player.stats.damageMult = 1; // Base
    
    // Apply event modifiers
    if (state.activeEvent === 'flu') state.player.stats.speedMult = 0.6;
    if (state.activeEvent === 'adrenaline') state.player.stats.speedMult = 1.4;

    // Apply active buff modifiers
    for (let i = state.player.activeBuffs.length - 1; i >= 0; i--) {
        const buff = state.player.activeBuffs[i];
        buff.timer--;
        if (buff.type === 'speed') state.player.stats.speedMult += 0.4;
        if (buff.type === 'damage') state.player.stats.damageMult += 0.3;
        if (buff.type === 'defense') {/* Logic handled in damage calc */ }
        if (buff.type === 'regen' && buff.timer % 60 === 0) state.player.health = Math.min(state.player.maxHealth, state.player.health + 1);
        
        if (buff.timer <= 0) state.player.activeBuffs.splice(i, 1);
    }

    // Status Effects
    const effects: string[] = [];
    state.player.activeBuffs.forEach(b => effects.push(b.type.toUpperCase()));
    if (state.activeEvent === 'flu') effects.push('GRIPPE');
    if (state.activeEvent === 'infection') effects.push('INFECTION');
    if (state.player.stunTimer > 0) {
        state.player.stunTimer--;
        effects.push('ÉTOURDI');
    }

    if (state.weather === 'drought') {
        effects.push('SÉCHERESSE');
        const isInside = state.buildings.some(b => 
            (b.type.includes('wall') || b.type.includes('door') || b.type === 'marmite') && 
            Math.hypot(state.player.pos.x - b.pos.x, state.player.pos.y - b.pos.y) < 60
        );
        if (!isInside && state.mode !== 'dev') {
            effects.push('CHALEUR (-HP)');
            state.player.health -= 0.016; 
        }
    }

    if (state.weather === 'snow' && !state.player.hasFurCoat) {
        effects.push('FROID');
        state.player.hunger -= 0.05; 
        if (Math.random() < 0.01 && state.mode !== 'dev') {
            state.player.health -= 0.5;
            effects.push('HYPOTHERMIE');
        }
    }

    if (state.player.statusEffects.includes('EMPOISONNÉ')) {
        effects.push('EMPOISONNÉ');
        state.player.thirst -= 0.5;
        if (state.player.thirst <= 10) {
             state.player.thirst = 10;
             const idx = state.player.statusEffects.indexOf('EMPOISONNÉ');
             if (idx > -1) state.player.statusEffects.splice(idx, 1);
        }
    }

    let hDecay = HUNGER_DECAY;
    let tDecay = THIRST_DECAY;
    if (state.mode === 'hardcore' && state.day >= 3) {
        hDecay *= 1.5;
        tDecay *= 1.5;
    }
    
    if (state.mode !== 'dev') {
        state.player.hunger = Math.max(0, state.player.hunger - hDecay);
        state.player.thirst = Math.max(0, state.player.thirst - tDecay);
        if (state.player.hunger <= 0 || state.player.thirst <= 0) {
            state.player.health -= 0.05; 
        }
    } else {
        state.player.health = 100;
        state.player.hunger = 100;
        state.player.thirst = 100;
    }

    if (state.player.health <= 0) state.gameOver = true;
    state.player.statusEffects = [...new Set([...state.player.statusEffects.filter(e => e === 'EMPOISONNÉ'), ...effects])];

    if (Math.random() < 0.0003) spawnMeteorite();
    if (state.weather === 'storm' && state.tornados.length < 1 && Math.random() < 0.01) {
        state.tornados.push({
            id: `torn-${Date.now()}`, type: 'tornado', pos: { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE },
            size: 40, color: '#9CA3AF', health: 9999, maxHealth: 9999,
            lifeTime: 2000, angle: 0
        });
        setUiState(p => ({...p, narrative: "ALERTE TORNADE !"}));
    }
    state.tornados.forEach(t => {
        t.lifeTime--; t.angle += 0.1;
        t.pos.x += Math.cos(t.angle * 3) * 3; t.pos.y += Math.sin(t.angle * 2) * 3;
        [state.player, ...state.zombies, ...state.buildings, ...state.resources].forEach(e => {
            const d = Math.hypot(e.pos.x - t.pos.x, e.pos.y - t.pos.y);
            if (d < 200) {
                e.pos.x += (t.pos.x - e.pos.x) * 0.02; e.pos.y += (t.pos.y - e.pos.y) * 0.02;
                if (d < 50) { e.health -= 5; if ((e.type.includes('wall') || e.type.includes('turret')) && Math.random() < 0.05) { e.health = 0; spawnParticle(e.pos, e.color, 10); } }
            }
        });
        spawnParticle(t.pos, '#6B7280', 2, 2);
    });
    state.tornados = state.tornados.filter(t => t.lifeTime > 0);

    if (state.player.weaponCooldown > 0) state.player.weaponCooldown--;

    let dx = 0, dy = 0;
    if (state.player.stunTimer <= 0) {
        if (keys.current['KeyW'] || keys.current['ArrowUp']) dy -= 1;
        if (keys.current['KeyS'] || keys.current['ArrowDown']) dy += 1;
        if (keys.current['KeyA'] || keys.current['ArrowLeft']) dx -= 1;
        if (keys.current['KeyD'] || keys.current['ArrowRight']) dx += 1;

        if (joystickRef.current.active) {
            const jdx = joystickRef.current.current.x - joystickRef.current.origin.x;
            const jdy = joystickRef.current.current.y - joystickRef.current.origin.y;
            const dist = Math.hypot(jdx, jdy);
            if (dist > 5) { dx = jdx / Math.min(dist, 50); dy = jdy / Math.min(dist, 50); }
        } else if (Math.abs(dx) > 0 || Math.abs(dy) > 0) { const l = Math.hypot(dx, dy); dx/=l; dy/=l; }
    }

    const effectiveSpeed = PLAYER_SPEED * state.player.stats.speedMult;
    let nextX = state.player.pos.x + dx * effectiveSpeed;
    let nextY = state.player.pos.y + dy * effectiveSpeed;
    
    let canMove = true;
    for (const b of state.buildings) {
        if (b.type.includes('door')) continue; 
        if (b.type.includes('spikes') || b.type === 'mine' || b.type === 'farm_plot' || b.type === 'decoy') continue;
        if (Math.hypot(nextX - b.pos.x, nextY - b.pos.y) < b.size + state.player.size) { canMove = false; break; }
    }
    if (canMove) { state.player.pos.x = Math.max(0, Math.min(WORLD_SIZE, nextX)); state.player.pos.y = Math.max(0, Math.min(WORLD_SIZE, nextY)); }

    if (keys.current['Space']) handleInteract();

    state.loot.forEach(l => {
        if (Math.hypot(state.player.pos.x - l.pos.x, state.player.pos.y - l.pos.y) < state.player.size + l.size) {
            l.lifeTime = 0;
            if (l.resourceType === 'food') state.player.inventory.food += l.amount || 10;
            if (l.resourceType === 'money') state.player.money += l.amount || 10;
            if (l.resourceType === 'rare_ore') state.player.inventory.rare_ore += l.amount || 1;
            if (l.resourceType === 'wool') state.player.inventory.wool += l.amount || 1;
        }
    });
    state.loot = state.loot.filter(l => l.lifeTime > 0);

    state.animals.forEach(anim => {
        if (anim.moveTimer <= 0) { anim.targetPos = { x: anim.pos.x + (Math.random() - 0.5) * 200, y: anim.pos.y + (Math.random() - 0.5) * 200 }; anim.moveTimer = 200 + Math.random() * 200; }
        anim.moveTimer--;
        const adx = anim.targetPos.x - anim.pos.x; const ady = anim.targetPos.y - anim.pos.y; const dist = Math.hypot(adx, ady);
        if (dist > 5) { anim.pos.x += (adx/dist) * 0.5; anim.pos.y += (ady/dist) * 0.5; }
    });
    for (let i = state.animals.length - 1; i >= 0; i--) {
        if (state.animals[i].health <= 0) {
            spawnLoot(state.animals[i].pos, 'food', 15);
            if (state.animals[i].variant === 'sheep') spawnLoot(state.animals[i].pos, 'wool', 2);
            state.animals.splice(i, 1);
        }
    }
    if (state.animals.length < 20 && Math.random() < 0.005) { 
        const isSheep = Math.random() > 0.6;
        state.animals.push({
            id: `cow-${Date.now()}`, type: 'animal', variant: isSheep ? 'sheep' : 'cow',
            pos: { x: Math.random() * WORLD_SIZE, y: Math.random() * WORLD_SIZE },
            size: isSheep ? 14 : 18, color: isSheep ? '#E5E7EB' : '#78350F', health: 30, maxHealth: 30, moveTimer: 0, targetPos: {x:0,y:0}
        });
    }

    let spawnChance = (0.03 + (state.day * 0.005)) * 0.2; 
    if (state.day <= 4) spawnChance *= 0.25;
    if (state.mode === 'hardcore') spawnChance *= 2;

    if (state.isNight && Math.random() < spawnChance) {
        const angle = Math.random() * Math.PI * 2; const dist = 800;
        const spawnPos = { x: state.player.pos.x + Math.cos(angle) * dist, y: state.player.pos.y + Math.sin(angle) * dist };
        spawnPos.x = Math.max(50, Math.min(WORLD_SIZE - 50, spawnPos.x)); spawnPos.y = Math.max(50, Math.min(WORLD_SIZE - 50, spawnPos.y));
        const r = Math.random();
        let variant: Zombie['variant'] = 'normal'; 
        let zHealth = 20 + state.day * 5; 
        let zSpeed = 2 + state.day * 0.1; 
        let zSize = 14; 
        let zColor = '#EF4444';
        
        if (state.mode === 'hardcore') { zHealth *= 1.5; zSpeed *= 1.2; }

        if (state.nightEvent === 'full_moon' && r > 0.8) {
             variant = 'werewolf'; zHealth = 100 + state.day * 10; zSize = 18; zColor = '#5B21B6'; zSpeed = 8;
        } else {
            if (r > 0.95) { variant = 'boss'; zHealth *= 4; zSize = 25; zColor = '#7C3AED'; zSpeed *= 0.7; }
            else if (r > 0.85) { variant = 'tank'; zHealth *= 2; zSize = 20; zColor = '#06B6D4'; zSpeed *= 0.5; }
            else if (r > 0.8 && state.day > 4) { variant = 'exploder'; zHealth *= 0.5; zSize = 16; zColor = '#10B981'; zSpeed *= 1.2; } 
            else if (r > 0.7) { variant = 'sprinter'; zHealth *= 0.6; zSize = 12; zColor = '#F59E0B'; zSpeed *= 1.6; }
        }
        
        if (state.nightEvent === 'blood_moon') {
            zSpeed *= 1.5;
            zColor = '#991B1B';
        }

        state.zombies.push({ id: `z-${Date.now()}-${Math.random()}`, type: 'zombie', variant, pos: spawnPos, size: zSize, color: zColor, health: zHealth, maxHealth: zHealth, speed: zSpeed, damage: variant === 'boss' ? 20 : 5 });
    }

    state.zombies.forEach(z => {
        if (!state.isNight) { z.health -= 0.2; if (Math.random() < 0.1) spawnParticle(z.pos, '#F97316', 1); }
        let target: Entity = state.player; let minDist = Math.hypot(state.player.pos.x - z.pos.x, state.player.pos.y - z.pos.y);
        state.buildings.filter(b => b.type === 'decoy').forEach(d => { const dist = Math.hypot(d.pos.x - z.pos.x, d.pos.y - z.pos.y); if (dist < 500 && dist < minDist) { minDist = dist; target = d; } });
        if (target.type === 'player') { state.buildings.forEach(b => { const dist = Math.hypot(b.pos.x - z.pos.x, b.pos.y - z.pos.y); if (dist < b.size + z.size + 10) { target = b; minDist = dist; } }); }
        
        if (z.variant === 'exploder' && minDist < 60) { z.health = 0; spawnParticle(z.pos, '#F59E0B', 30, 2); [state.player, ...state.buildings, ...state.animals].forEach(e => { if (Math.hypot(e.pos.x - z.pos.x, e.pos.y - z.pos.y) < 100) { e.health -= 100; } }); soundManager.playSfx('hit'); }
        
        if (z.variant === 'werewolf' && minDist < 200 && minDist > 50 && Math.random() < 0.05) {
            z.pos.x += (target.pos.x - z.pos.x) * 0.5;
            z.pos.y += (target.pos.y - z.pos.y) * 0.5;
            soundManager.playSfx('werewolf_howl');
        }

        const dx = target.pos.x - z.pos.x; const dy = target.pos.y - z.pos.y; const dist = Math.hypot(dx, dy);
        
        if (dist > z.size + target.size) { z.pos.x += (dx / dist) * z.speed; z.pos.y += (dy / dist) * z.speed; } 
        else { 
            let dmg = z.damage * (state.mode === 'hardcore' ? 1.5 : 1);
            if (state.nightEvent === 'blood_moon') dmg *= 2;

            if (target.type === 'player') { 
                 // Defense Buff Reduction
                 const hasDefense = state.player.activeBuffs.some(b => b.type === 'defense');
                 if (hasDefense) dmg *= 0.5;

                 if(state.mode !== 'dev') state.player.health -= dmg * 0.05; 
                 if (z.variant === 'werewolf' && state.player.stunTimer <= 0) {
                     state.player.stunTimer = 60;
                     soundManager.playSfx('hit');
                 }
            } else { target.health -= dmg * 0.2; } 
        }
    });
    for (let i = state.zombies.length - 1; i >= 0; i--) { 
        if (state.zombies[i].health <= 0) { 
            const isBoss = state.zombies[i].variant === 'boss';
            spawnLoot(state.zombies[i].pos, 'money', isBoss ? 50 : 2); 
            state.zombies.splice(i, 1); 
        } 
    }

    state.buildings = state.buildings.filter(b => b.health > 0);
    state.buildings.forEach(b => {
        if (b.type.startsWith('turret')) { if (!b.cooldown) b.cooldown = 0; if (b.cooldown > 0) b.cooldown--; if (b.cooldown <= 0) { const target = state.zombies.find(z => Math.hypot(z.pos.x - b.pos.x, z.pos.y - b.pos.y) < (b.type === 'turret_sniper' ? 500 : 200)); if (target) { const angle = Math.atan2(target.pos.y - b.pos.y, target.pos.x - b.pos.x); state.bullets.push({ id: `b-${Math.random()}`, type: 'bullet', pos: { ...b.pos }, size: 4, color: '#F59E0B', velocity: { x: Math.cos(angle) * 10, y: Math.sin(angle) * 10 }, damage: (b.type === 'turret_flame' ? 3 : 20) * state.player.stats.damageMult, lifeTime: 60, health: 1, maxHealth: 1 }); b.cooldown = b.type === 'turret_flame' ? 5 : 30; soundManager.playSfx('shoot'); } } }
        
        // Advanced Farming Logic
        if (b.type === 'farm_plot' && !b.isDead) {
            if (!b.growth) b.growth = 0;
            if (!b.water) b.water = 0;
            if (!b.timeWithoutWater) b.timeWithoutWater = 0;

            if (b.currentSeed) {
                const seedData = SEEDS[b.currentSeed];
                // Water consumption
                if (state.weather === 'rain') {
                    b.water = 100;
                } else {
                    if (b.water > 0) {
                        b.water -= seedData.waterRate;
                        b.timeWithoutWater = 0;
                        if (state.weather !== 'snow') {
                            b.growth += seedData.growthSpeed;
                        }
                    } else {
                        b.timeWithoutWater++;
                        // DIE IF NO WATER FOR 1 FULL DAY (18000 frames)
                        if (b.timeWithoutWater > DAY_LENGTH) { 
                            b.isDead = true;
                            b.growth = 0;
                        }
                    }
                }
                if (b.growth > 100) b.growth = 100;
            }
        }
    });
    state.bullets.forEach(b => { b.pos.x += b.velocity.x; b.pos.y += b.velocity.y; b.lifeTime--; state.zombies.forEach(z => { if (Math.hypot(b.pos.x - z.pos.x, b.pos.y - z.pos.y) < z.size + b.size) { z.health -= b.damage * state.player.stats.damageMult; b.lifeTime = 0; spawnParticle(z.pos, '#7F1D1D', 3); } }); });
    state.bullets = state.bullets.filter(b => b.lifeTime > 0);

    if (Math.random() < 0.2) {
        setUiState(prev => ({
            ...prev,
            wood: Math.floor(state.player.inventory.wood),
            stone: Math.floor(state.player.inventory.stone),
            food: Math.floor(state.player.inventory.food),
            money: Math.floor(state.player.money),
            rare_ore: Math.floor(state.player.inventory.rare_ore),
            wool: Math.floor(state.player.inventory.wool),
            hasFurCoat: state.player.hasFurCoat,
            activeEvent: state.activeEvent,
            health: Math.floor(state.player.health),
            maxHealth: Math.floor(state.player.maxHealth),
            hunger: Math.floor(state.player.hunger),
            thirst: Math.floor(state.player.thirst),
            canteen: { ...state.player.canteen },
            statusEffects: [...state.player.statusEffects],
            isNight: state.isNight, gameOver: state.gameOver, nightEvent: state.nightEvent,
            timeLeft: Math.floor((state.isNight ? 1.0 - state.timeOfDay : NIGHT_START - state.timeOfDay) * DAY_LENGTH / 60),
            weather: state.weather, forecast: state.forecast,
            seedBag: { ...state.player.seedBag }
        }));
    }
  };

  useEffect(() => {
    if (view !== 'game') return;

    let animationFrameId: number;
    const loop = () => {
      if (!gameState.current.gameOver) update();
      draw();
      animationFrameId = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(animationFrameId);
  }, [uiState.selectedBuild, uiState.activeSlotIndex, view, uiState.deleteMode, uiState.selectedSeed]);

  const handleSlotSelect = (index: number) => {
      if (uiState.activeSlotIndex === index) {
          setUiState(s => ({...s, activeSlotIndex: -1}));
          gameState.current.player.currentWeaponIndex = -1;
      } else {
          setUiState(s => ({...s, activeSlotIndex: index}));
          const weaponCount = gameState.current.player.weapons.length;
          if (index < weaponCount) {
              gameState.current.player.currentWeaponIndex = index;
          } else {
              gameState.current.player.currentWeaponIndex = -1;
          }
      }
  };

  const drawTree = (ctx: CanvasRenderingContext2D, res: ResourceNode, state: GameState) => {
      const isDrought = state.weather === 'drought';
      const isWinter = state.weather === 'snow';
      
      ctx.fillStyle = '#451a03';
      ctx.fillRect(res.pos.x - 4, res.pos.y, 8, 12);

      if (isDrought) {
        ctx.fillStyle = '#65A30D'; 
        ctx.beginPath(); ctx.roundRect(res.pos.x - 6, res.pos.y - res.size, 12, res.size, 6); ctx.fill();
        ctx.beginPath(); ctx.roundRect(res.pos.x + 6, res.pos.y - res.size + 10, 8, 4, 2); ctx.roundRect(res.pos.x + 14, res.pos.y - res.size - 5, 4, 15, 2); ctx.fill();
        ctx.beginPath(); ctx.roundRect(res.pos.x - 14, res.pos.y - res.size + 15, 8, 4, 2); ctx.roundRect(res.pos.x - 18, res.pos.y - res.size + 5, 4, 14, 2); ctx.fill();
      } else if (isWinter) {
          ctx.strokeStyle = '#94A3B8'; ctx.lineWidth = 2; ctx.beginPath();
          ctx.moveTo(res.pos.x, res.pos.y - res.size/2); ctx.lineTo(res.pos.x - 10, res.pos.y - res.size);
          ctx.moveTo(res.pos.x, res.pos.y - res.size/2); ctx.lineTo(res.pos.x + 10, res.pos.y - res.size);
          ctx.moveTo(res.pos.x, res.pos.y - res.size/2 + 5); ctx.lineTo(res.pos.x, res.pos.y - res.size - 5); ctx.stroke();
          ctx.fillStyle = '#E2E8F0';
          ctx.beginPath(); ctx.arc(res.pos.x, res.pos.y - 15, 8, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.arc(res.pos.x - 6, res.pos.y - 8, 6, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.arc(res.pos.x + 6, res.pos.y - 8, 6, 0, Math.PI*2); ctx.fill();
      } else {
          ctx.fillStyle = '#166534';
          ctx.beginPath(); ctx.arc(res.pos.x, res.pos.y - 12, res.size * 0.6, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.arc(res.pos.x - 10, res.pos.y - 5, res.size * 0.5, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.arc(res.pos.x + 10, res.pos.y - 5, res.size * 0.5, 0, Math.PI*2); ctx.fill();
          ctx.fillStyle = '#22c55e'; 
          ctx.beginPath(); ctx.arc(res.pos.x - 5, res.pos.y - 15, res.size * 0.3, 0, Math.PI*2); ctx.fill();
          ctx.beginPath(); ctx.arc(res.pos.x + 5, res.pos.y - 8, res.size * 0.25, 0, Math.PI*2); ctx.fill();
      }
  };

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.getContext('2d')) return;
    const ctx = canvas.getContext('2d')!;
    if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth; canvas.height = window.innerHeight;
    }

    const state = gameState.current;
    const cam = getCameraOffset();

    // Background
    let bgColor = '#455A64'; 
    if (state.isNight) {
        if (state.nightEvent === 'blood_moon') bgColor = '#2a0a0a';
        else if (state.nightEvent === 'full_moon') bgColor = '#1e293b';
        else bgColor = '#0F172A';
    }
    else if (state.weather === 'snow') bgColor = '#E2E8F0'; 
    else if (state.weather === 'drought') bgColor = '#D6D3D1'; 

    ctx.fillStyle = bgColor; 
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(-cam.x, -cam.y);

    if (state.weather === 'snow') { ctx.fillStyle = '#F8FAFC'; ctx.fillRect(0,0, WORLD_SIZE, WORLD_SIZE); } 
    else if (state.weather === 'drought') { ctx.fillStyle = '#F5F5F4'; ctx.fillRect(0,0, WORLD_SIZE, WORLD_SIZE); }
    
    ctx.strokeStyle = '#EF4444'; ctx.lineWidth = 10; ctx.strokeRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    state.waterTiles.forEach(w => {
        ctx.fillStyle = '#3B82F6';
        if (state.weather === 'drought') ctx.fillStyle = '#93C5FD'; 
        const size = state.weather === 'drought' ? w.size * 0.6 : w.size;
        ctx.beginPath(); ctx.arc(w.pos.x, w.pos.y, size, 0, Math.PI*2); ctx.fill();
    });

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    [...state.resources, ...state.buildings, ...state.zombies, state.player, ...state.animals].forEach(e => {
        if(e.type === 'farm_plot' || e.type.includes('door') || e.type === 'water_tile') return; 
        ctx.beginPath(); ctx.ellipse(e.pos.x + 5, e.pos.y + 5, e.size, e.size * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    });

    state.decorations.forEach(d => {
        ctx.fillStyle = d.color;
        if (state.weather === 'snow') ctx.fillStyle = '#CBD5E1'; 
        else if (state.weather === 'drought') ctx.fillStyle = '#A8A29E';
        ctx.beginPath(); ctx.arc(d.pos.x, d.pos.y, d.size, 0, Math.PI*2); ctx.fill();
    });

    state.buildings.filter(b => b.type === 'farm_plot').forEach(b => {
        // Soil
        ctx.fillStyle = b.isDead ? '#52525B' : '#3E2723';
        ctx.fillRect(b.pos.x - b.size, b.pos.y - b.size, b.size*2, b.size*2);
        
        // Water Level
        if ((b.water || 0) > 0) { ctx.fillStyle = 'rgba(59, 130, 246, 0.5)'; ctx.fillRect(b.pos.x-b.size, b.pos.y-b.size, b.size*2, b.size*2); }
        
        // Plant
        if (b.currentSeed && !b.isDead) {
            const growth = b.growth || 0;
            ctx.fillStyle = growth >= 100 ? '#EAB308' : '#22C55E';
            if (b.currentSeed === 'melon') ctx.fillStyle = growth >= 100 ? '#EF4444' : '#10B981';
            if (b.currentSeed === 'chili') ctx.fillStyle = growth >= 100 ? '#DC2626' : '#16A34A';
            if (b.currentSeed === 'pumpkin') ctx.fillStyle = growth >= 100 ? '#F97316' : '#15803D';
            if (b.currentSeed === 'blueberry') ctx.fillStyle = '#1D4ED8';
            if (b.currentSeed === 'lavender') ctx.fillStyle = '#A78BFA';
            if (b.currentSeed === 'golden_root') ctx.fillStyle = '#FCD34D';

            const h = (growth / 100) * b.size * 1.5;
            ctx.fillRect(b.pos.x - 5, b.pos.y - h + 10, 10, h);

            // Ready Check
            if (growth >= 100) {
                ctx.fillStyle = 'lime';
                ctx.beginPath(); ctx.arc(b.pos.x, b.pos.y - 25, 8, 0, Math.PI*2); ctx.fill();
                ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.beginPath(); 
                ctx.moveTo(b.pos.x - 4, b.pos.y - 25); ctx.lineTo(b.pos.x, b.pos.y - 21); ctx.lineTo(b.pos.x + 4, b.pos.y - 29); ctx.stroke();
            }
        }

        // Dead X
        if (b.isDead) {
            ctx.strokeStyle = 'red'; ctx.lineWidth = 3;
            ctx.beginPath(); 
            ctx.moveTo(b.pos.x - 8, b.pos.y - 25); ctx.lineTo(b.pos.x + 8, b.pos.y - 9);
            ctx.moveTo(b.pos.x + 8, b.pos.y - 25); ctx.lineTo(b.pos.x - 8, b.pos.y - 9);
            ctx.stroke();
        }

        // Water Drop (Thirsty)
        if (!b.isDead && b.currentSeed && (b.water || 0) <= 0 && !state.isNight) {
            ctx.fillStyle = '#3B82F6';
            ctx.beginPath(); ctx.arc(b.pos.x, b.pos.y - 25, 6, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = 'white'; ctx.font = '10px Arial'; ctx.fillText('!', b.pos.x - 2, b.pos.y - 22);
        }
    });

    state.buildings.filter(b => b.type !== 'farm_plot').forEach(b => {
        if (b.type.includes('door')) {
            ctx.fillStyle = b.color; ctx.fillRect(b.pos.x - b.size, b.pos.y - b.size/4, b.size*2, b.size/2); 
            ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(b.pos.x + 5, b.pos.y, 2, 0, Math.PI*2); ctx.fill(); 
        } else if (b.type === 'marmite') {
            ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(b.pos.x, b.pos.y, b.size, 0, Math.PI, false); ctx.fill(); 
            ctx.fillStyle = '#6B7280'; ctx.fillRect(b.pos.x - b.size, b.pos.y - b.size, b.size*2, 5); 
        } else if (b.type === 'turret_flame') {
            // Distinct Color for Flame Turret (Red/Orange)
            ctx.fillStyle = '#7f1d1d'; // Dark Red Base
            ctx.beginPath(); ctx.arc(b.pos.x, b.pos.y, b.size, 0, Math.PI*2); ctx.fill();
            // Head
            ctx.save();
            ctx.translate(b.pos.x, b.pos.y);
            const angle = Date.now() / 500;
            ctx.rotate(angle);
            ctx.fillStyle = '#f97316'; // Orange Head
            ctx.fillRect(0, -4, b.size + 5, 8);
            ctx.restore();
        } else if (b.type === 'turret_basic') {
            // Distinct Color for Basic Turret (Army Green)
            ctx.fillStyle = '#14532d'; // Dark Green Base
            ctx.beginPath(); ctx.arc(b.pos.x, b.pos.y, b.size, 0, Math.PI*2); ctx.fill();
            // Head
            ctx.save();
            ctx.translate(b.pos.x, b.pos.y);
            const angle = Date.now() / 500;
            ctx.rotate(angle);
            ctx.fillStyle = '#22c55e'; // Lighter Green Head
            ctx.fillRect(0, -3, b.size + 5, 6);
            ctx.restore();
        } else if (b.type.includes('spikes')) {
            // Distinct Sharp Look for Spikes
            ctx.fillStyle = '#374151'; // Dark gray plate
            ctx.fillRect(b.pos.x - b.size, b.pos.y - b.size, b.size*2, b.size*2);
            ctx.fillStyle = '#d1d5db'; // Silver spikes
            const s = b.size;
            ctx.beginPath();
            ctx.moveTo(b.pos.x - s + 2, b.pos.y - s + 2); ctx.lineTo(b.pos.x, b.pos.y); ctx.lineTo(b.pos.x + s - 2, b.pos.y - s + 2);
            ctx.moveTo(b.pos.x - s + 2, b.pos.y + s - 2); ctx.lineTo(b.pos.x, b.pos.y); ctx.lineTo(b.pos.x + s - 2, b.pos.y + s - 2);
            ctx.fill();
        } else if (b.type.includes('wall')) {
            ctx.fillStyle = b.color;
            ctx.fillRect(b.pos.x - b.size, b.pos.y - b.size, b.size*2, b.size*2);
            if(b.type === 'wall_obsidian') { ctx.strokeStyle = '#7C3AED'; ctx.lineWidth = 2; ctx.strokeRect(b.pos.x - b.size, b.pos.y - b.size, b.size*2, b.size*2); }
        } else {
            ctx.fillStyle = b.color;
            ctx.fillRect(b.pos.x - b.size, b.pos.y - b.size, b.size*2, b.size*2);
        }

        if (b.health < b.maxHealth) {
             ctx.fillStyle = 'red'; ctx.fillRect(b.pos.x - 15, b.pos.y - 25, 30, 4);
             ctx.fillStyle = '#10B981'; ctx.fillRect(b.pos.x - 15, b.pos.y - 25, 30 * (b.health/b.maxHealth), 4);
        }
    });

    state.resources.forEach(res => {
        if (res.type === 'meteorite_rock') {
            ctx.fillStyle = '#4C1D95';
            ctx.beginPath(); ctx.moveTo(res.pos.x, res.pos.y - res.size);
            for(let i=0; i<7; i++) { const a = (i/7) * Math.PI*2; const r = res.size * (0.8 + Math.random()*0.4); ctx.lineTo(res.pos.x + Math.cos(a)*r, res.pos.y + Math.sin(a)*r); }
            ctx.fill(); ctx.shadowColor = '#8B5CF6'; ctx.shadowBlur = 10; ctx.stroke(); ctx.shadowBlur = 0;
        } else if (res.type === 'rock') {
            ctx.fillStyle = '#57534E';
            ctx.beginPath();
            ctx.moveTo(res.pos.x - res.size + 5, res.pos.y);
            ctx.lineTo(res.pos.x - 5, res.pos.y - res.size + 5);
            ctx.lineTo(res.pos.x + res.size - 5, res.pos.y - 5);
            ctx.lineTo(res.pos.x + 5, res.pos.y + res.size - 5);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#78716c';
            ctx.beginPath(); ctx.arc(res.pos.x - 5, res.pos.y - 5, res.size/3, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#44403c';
            ctx.beginPath(); ctx.arc(res.pos.x + 8, res.pos.y + 8, res.size/4, 0, Math.PI*2); ctx.fill();
        } else if (res.type === 'tree') {
            drawTree(ctx, res, state);
        }
    });

    state.tornados.forEach(t => {
        ctx.fillStyle = 'rgba(107, 114, 128, 0.4)';
        for(let i=0; i<5; i++) { const r = t.size * (1 - i*0.15); const yOff = i * 15; ctx.beginPath(); ctx.ellipse(t.pos.x + Math.sin(Date.now()*0.01 + i)*10, t.pos.y - yOff, r, r/2, 0, 0, Math.PI*2); ctx.fill(); }
    });

    state.animals.forEach(a => { ctx.fillStyle = a.color; ctx.fillRect(a.pos.x - 10, a.pos.y - 8, 20, 16); ctx.fillStyle = 'white'; ctx.fillRect(a.pos.x - 5, a.pos.y - 5, 10, 10); });
    
    state.zombies.forEach(z => {
        ctx.fillStyle = z.color;
        if (z.variant === 'exploder') { const pulse = Math.sin(Date.now() * 0.01) * 5; ctx.beginPath(); ctx.arc(z.pos.x, z.pos.y, z.size + pulse, 0, Math.PI*2); ctx.fill(); }
        else if (z.variant === 'werewolf') {
            ctx.fillStyle = '#5B21B6';
            ctx.beginPath();
            ctx.moveTo(z.pos.x, z.pos.y - 15);
            ctx.lineTo(z.pos.x + 10, z.pos.y + 5);
            ctx.lineTo(z.pos.x, z.pos.y + 15);
            ctx.lineTo(z.pos.x - 10, z.pos.y + 5);
            ctx.fill();
            ctx.fillStyle = 'red';
            ctx.beginPath(); ctx.arc(z.pos.x - 4, z.pos.y - 5, 2, 0, Math.PI*2); ctx.fill();
            ctx.beginPath(); ctx.arc(z.pos.x + 4, z.pos.y - 5, 2, 0, Math.PI*2); ctx.fill();
        }
        else { ctx.beginPath(); ctx.arc(z.pos.x, z.pos.y, z.size, 0, Math.PI*2); ctx.fill(); }
        
        if (z.health < z.maxHealth) { ctx.fillStyle = 'red'; ctx.fillRect(z.pos.x - 10, z.pos.y - 25, 20, 3); ctx.fillStyle = 'green'; ctx.fillRect(z.pos.x - 10, z.pos.y - 25, 20 * (z.health/z.maxHealth), 3); }
    });
    
    state.loot.forEach(l => {
        ctx.fillStyle = l.resourceType === 'money' ? '#FBBF24' : (l.resourceType === 'food' ? '#F87171' : (l.resourceType === 'rare_ore' ? '#8B5CF6' : (l.resourceType === 'wool' ? '#E5E7EB' : '#FFF'))); 
        ctx.beginPath(); ctx.arc(l.pos.x, l.pos.y, 8, 0, Math.PI*2); ctx.fill();
    });

    const p = state.player;
    if (p.currentWeaponIndex >= 0) {
        ctx.fillStyle = p.weapons[p.currentWeaponIndex].color;
        ctx.fillRect(p.pos.x + 10, p.pos.y - 5, 10, 4); 
    }
    ctx.fillStyle = '#3B82F6'; ctx.beginPath(); ctx.arc(p.pos.x, p.pos.y, p.size, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#93C5FD'; ctx.beginPath(); ctx.arc(p.pos.x, p.pos.y-3, p.size*0.6, 0, Math.PI*2); ctx.fill();

    state.bullets.forEach(b => { ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(b.pos.x, b.pos.y, b.size, 0, Math.PI*2); ctx.fill(); });
    state.particles.forEach(pt => { ctx.globalAlpha = pt.alpha; ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.pos.x, pt.pos.y, pt.size, 0, Math.PI*2); ctx.fill(); ctx.globalAlpha = 1; });

    if (uiState.selectedBuild) {
        const worldMouse = { x: mousePos.current.x + cam.x, y: mousePos.current.y + cam.y };
        const gridX = Math.round(worldMouse.x / 40) * 40;
        const gridY = Math.round(worldMouse.y / 40) * 40;
        ctx.strokeStyle = 'white'; ctx.strokeRect(gridX - 18, gridY - 18, 36, 36);
    }

    if (uiState.deleteMode) {
        const worldMouse = { x: mousePos.current.x + cam.x, y: mousePos.current.y + cam.y };
        ctx.strokeStyle = 'red'; ctx.lineWidth = 3; 
        ctx.beginPath();
        ctx.moveTo(worldMouse.x - 10, worldMouse.y - 10); ctx.lineTo(worldMouse.x + 10, worldMouse.y + 10);
        ctx.moveTo(worldMouse.x + 10, worldMouse.y - 10); ctx.lineTo(worldMouse.x - 10, worldMouse.y + 10);
        ctx.stroke();
    }

    ctx.restore();

    // Filters
    if (state.isNight) {
        if (state.nightEvent === 'blood_moon') {
             ctx.fillStyle = 'rgba(255, 0, 0, 0.15)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        } else if (state.nightEvent === 'full_moon') {
             ctx.fillStyle = 'rgba(0, 0, 100, 0.1)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
    }

    if (state.weather === 'drought') {
        ctx.fillStyle = 'rgba(234, 88, 12, 0.2)'; 
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    if (state.weather === 'rain' || state.weather === 'storm') {
        ctx.strokeStyle = 'rgba(173, 216, 230, 0.4)'; ctx.lineWidth = 1; ctx.beginPath();
        for(let i=0; i<150; i++) { const x = Math.random() * canvas.width; const y = Math.random() * canvas.height; ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 15); }
        ctx.stroke();
    } else if (state.weather === 'snow') {
        ctx.fillStyle = 'white';
        for(let i=0; i<100; i++) { 
             const x = (Date.now() / 5 + i * 50) % canvas.width;
             const y = (Date.now() / 2 + i * 20) % canvas.height;
             ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI*2); ctx.fill(); 
        }
    }

    if (state.isNight && state.nightEvent !== 'full_moon') {
        ctx.fillStyle = 'rgba(10, 10, 20, 0.65)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'destination-out';
        let lightRadius = 250;
        // Light Buff Logic
        const lightBuff = p.activeBuffs.find(b => b.type === 'light');
        if (lightBuff) lightRadius = 400;

        const drawLight = (x:number, y:number, r:number) => { const g = ctx.createRadialGradient(x,y,r*0.1, x,y,r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); };
        drawLight(p.pos.x-cam.x, p.pos.y-cam.y, lightRadius);
        state.buildings.forEach(b => { if(b.type === 'lamp') drawLight(b.pos.x-cam.x, b.pos.y-cam.y, 300); });
        ctx.globalCompositeOperation = 'source-over';
    }

    if (joystickRef.current.active) {
        const j = joystickRef.current; ctx.beginPath(); ctx.arc(j.origin.x, j.origin.y, 50, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'; ctx.fill(); ctx.strokeStyle = 'white'; ctx.stroke();
        const dx = j.current.x - j.origin.x; const dy = j.current.y - j.origin.y; const dist = Math.min(Math.hypot(dx, dy), 50); const angle = Math.atan2(dy, dx);
        ctx.beginPath(); ctx.arc(j.origin.x + Math.cos(angle)*dist, j.origin.y + Math.sin(angle)*dist, 20, 0, Math.PI*2); ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'; ctx.fill();
    }
  };

  if (view === 'menu') {
      return (
          <div className="w-full h-screen bg-black flex flex-col items-center justify-center relative overflow-hidden font-mono">
              <div className="absolute inset-0 bg-gradient-to-br from-gray-900 via-red-900 to-black z-0"></div>
              <div className="z-10 text-center flex flex-col gap-6 p-8 bg-black/50 backdrop-blur-md rounded-xl border border-red-800 shadow-2xl shadow-red-900/50">
                  <h1 className="text-8xl font-black text-white tracking-tighter drop-shadow-[0_5px_5px_rgba(255,0,0,0.8)]">Z-SURVIVAL</h1>
                  <p className="text-gray-400 italic">Construire. Défendre. Survivre.</p>
                  
                  <div className="flex flex-col gap-3 w-64 mx-auto mt-4">
                      <button onClick={() => { setUiState(p => ({...p, gameMode: 'normal'})); setView('game'); }} className="bg-green-700 hover:bg-green-600 text-white font-bold py-3 px-4 rounded border-b-4 border-green-900 active:border-0 active:translate-y-1">
                          START (Normal)
                      </button>
                      <div className="relative group">
                        <button onClick={() => { setUiState(p => ({...p, gameMode: 'hardcore'})); setView('game'); }} className="w-full bg-red-700 hover:bg-red-600 text-white font-bold py-3 px-4 rounded border-b-4 border-red-900 active:border-0 active:translate-y-1">
                            HARDCORE
                        </button>
                        <div className="hidden group-hover:block absolute left-full ml-2 top-0 bg-black text-xs text-red-200 p-2 w-48 rounded border border-red-500">
                           x2 Zombies, +Dégâts, +Faim/Soif, Événements Négatifs fréquents.
                        </div>
                      </div>
                      <button onClick={() => { setUiState(p => ({...p, gameMode: 'dev'})); setView('game'); }} className="bg-purple-700 hover:bg-purple-600 text-white font-bold py-3 px-4 rounded border-b-4 border-purple-900 active:border-0 active:translate-y-1">
                          DEV MODE
                      </button>
                      <button onClick={() => setView('wiki')} className="bg-blue-700 hover:bg-blue-600 text-white font-bold py-3 px-4 rounded border-b-4 border-blue-900 active:border-0 active:translate-y-1">
                          WIKI
                      </button>
                  </div>
              </div>
          </div>
      );
  }

  if (view === 'wiki') {
      return (
        <div className="w-full h-screen bg-gray-900 text-white p-8 overflow-y-auto font-sans">
          <button onClick={() => setView('menu')} className="fixed top-4 right-4 bg-gray-700 px-4 py-2 rounded hover:bg-gray-600">Retour Menu</button>
          <div className="max-w-4xl mx-auto space-y-8 pb-10">
            <h1 className="text-5xl font-black text-yellow-500 text-center mb-10 tracking-tighter">ENCYCLOPÉDIE DE SURVIE</h1>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <section className="bg-gray-800 p-6 rounded-xl border border-gray-700">
                    <h2 className="text-2xl font-bold text-blue-400 mb-4 border-b border-blue-900 pb-2">🌍 Les Bases & Saisons</h2>
                    <ul className="space-y-2 text-sm text-gray-300">
                        <li><strong className="text-white">Objectif:</strong> Survivre. Collectez le jour, défendez la nuit.</li>
                        <li><strong className="text-blue-300">Hiver:</strong> Froid glacial. Nécessite un Manteau (Craft avec Laine). Le manteau s'équipe automatiquement au début de l'hiver et se brise à la fin.</li>
                        <li><strong className="text-orange-300">Sécheresse:</strong> Canicule. Restez à l'intérieur ou près des murs pour éviter les dégâts de chaleur. Eau sale 50% poison.</li>
                        <li><strong className="text-purple-300">Nuits Spéciales:</strong>
                            <ul className="list-disc pl-4 mt-1 text-xs">
                                <li><span className="text-red-400">Lune de Sang:</span> Zombies enragés (Vitesse++, Dégâts++).</li>
                                <li><span className="text-purple-400">Pleine Lune:</span> Loups-garous (Sautent & Étourdissent).</li>
                            </ul>
                        </li>
                    </ul>
                </section>

                <section className="bg-gray-800 p-6 rounded-xl border border-gray-700">
                    <h2 className="text-2xl font-bold text-red-400 mb-4 border-b border-red-900 pb-2">🧟 Bestiaire</h2>
                    <ul className="space-y-2 text-sm text-gray-300">
                        <li><span className="text-red-500 font-bold">Normal:</span> La chair à canon standard.</li>
                        <li><span className="text-yellow-500 font-bold">Sprinter:</span> Très rapide, faible vie. Priorité absolue.</li>
                        <li><span className="text-blue-500 font-bold">Tank:</span> Lent, énorme PV. Encaissez ou fuyez.</li>
                        <li><span className="text-green-500 font-bold">Exploder:</span> Kamikaze. Explose au contact (Zone). Tuez à distance !</li>
                        <li><span className="text-purple-500 font-bold">Loup-Garou:</span> Saute sur le joueur et étourdit (Stun) pendant 1s.</li>
                        <li><span className="text-purple-400 font-bold">Boss:</span> Un cauchemar géant.</li>
                    </ul>
                </section>
            </div>

            <section className="bg-gray-800 p-6 rounded-xl border border-gray-700">
                <h2 className="text-2xl font-bold text-orange-400 mb-4 border-b border-orange-900 pb-2">🔨 Construction</h2>
                <div className="space-y-3 text-sm text-gray-300 h-64 overflow-y-auto pr-2 custom-scrollbar">
                    {BUILDINGS.map(b => (
                        <div key={b.name} className="flex items-start gap-2">
                            <span className="text-2xl">{b.icon}</span>
                            <div>
                                <strong className="text-white">{b.name}:</strong> {b.desc}
                                <div className="text-xs text-gray-500">Coût: {b.cost.wood} Bois {b.cost.stone > 0 && `, ${b.cost.stone} Pierre`} {b.cost.rare_ore && `, ${b.cost.rare_ore} Minérai`}</div>
                            </div>
                        </div>
                    ))}
                </div>
            </section>
          </div>
        </div>
      );
  }

  // --- RENDERING TOOLBAR HELPER ---
  const renderToolbarSlot = (index: number, content: React.ReactNode, isSelected: boolean, label?: string) => (
      <div 
        key={index}
        onClick={() => handleSlotSelect(index)}
        className={`w-14 h-14 border-2 rounded-lg bg-gray-900/80 flex items-center justify-center relative cursor-pointer hover:bg-gray-800 transition-all ${isSelected ? 'border-yellow-400 scale-110 shadow-[0_0_10px_rgba(250,204,21,0.5)]' : 'border-gray-600'}`}
      >
          {content}
          {label && <span className="absolute -bottom-4 text-[10px] text-gray-400 font-mono bg-black/80 px-1 rounded">{label}</span>}
          <span className="absolute top-0 left-1 text-[10px] text-gray-500">{index + 1}</span>
      </div>
  );

  return (
    <div className="relative w-full h-screen overflow-hidden bg-gray-900 text-white font-sans select-none touch-none">
      <canvas ref={canvasRef} className="block w-full h-full" />
      
      {/* Dev Panel Overlay */}
      {uiState.devPanelOpen && uiState.gameMode === 'dev' && (
          <div className="absolute top-20 right-4 w-64 bg-black/80 border border-purple-500 p-4 rounded z-50 pointer-events-auto">
              <h3 className="font-bold text-purple-400 border-b border-purple-700 mb-2">DEV TOOLS</h3>
              <div className="flex flex-col gap-2 text-xs">
                  <button onClick={() => gameState.current.day++} className="bg-gray-700 p-1 rounded">Jour Suivant</button>
                  <button onClick={() => gameState.current.timeOfDay = 0.55} className="bg-gray-700 p-1 rounded">Set Soirée</button>
                  <button onClick={() => { gameState.current.isNight = true; gameState.current.nightEvent = 'blood_moon'; }} className="bg-red-900 p-1 rounded">Set Blood Moon</button>
                  <button onClick={() => { gameState.current.isNight = true; gameState.current.nightEvent = 'full_moon'; }} className="bg-purple-900 p-1 rounded">Set Full Moon</button>
                  <button onClick={() => triggerDailyEvent('flu')} className="bg-red-900 p-1 rounded">Event: Grippe</button>
                  <button onClick={() => gameState.current.weather = 'snow'} className="bg-blue-900 p-1 rounded">Météo: Neige</button>
                  <button onClick={() => gameState.current.weather = 'drought'} className="bg-orange-900 p-1 rounded">Météo: Sécheresse</button>
              </div>
              <p className="text-[10px] text-gray-500 mt-2">Press 'O' to toggle</p>
          </div>
      )}

      {/* Top HUD */}
      <div className="absolute top-2 left-2 right-2 flex justify-between items-start pointer-events-none">
          <div className="bg-gray-800/80 p-2 rounded-lg border border-gray-700 backdrop-blur-sm flex flex-col gap-1 pointer-events-auto shadow-lg">
             <div className="flex gap-4 items-center">
                 <div className="flex flex-col gap-1">
                     <div className="w-24 h-3 bg-gray-900 rounded-full border border-gray-600 overflow-hidden relative">
                         <div className="h-full bg-red-600" style={{ width: `${(uiState.health / uiState.maxHealth) * 100}%` }}></div>
                         <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold shadow-black drop-shadow-md">HP</span>
                     </div>
                     <div className="w-24 h-3 bg-gray-900 rounded-full border border-gray-600 overflow-hidden relative">
                         <div className="h-full bg-orange-500" style={{ width: `${uiState.hunger}%` }}></div>
                         <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold shadow-black drop-shadow-md">FAIM</span>
                     </div>
                     <div className="w-24 h-3 bg-gray-900 rounded-full border border-gray-600 overflow-hidden relative">
                         <div className="h-full bg-blue-500" style={{ width: `${uiState.thirst}%` }}></div>
                         <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold shadow-black drop-shadow-md">SOIF</span>
                     </div>
                 </div>
                 <div className="text-xl font-bold text-yellow-400 drop-shadow-md">J-{uiState.day}</div>
                 <div className="text-sm font-bold text-green-400">{uiState.money}$</div>
             </div>
             <div className="flex gap-3 text-xs font-mono mt-1">
                 <span className="text-green-400 flex items-center">🪵 {uiState.wood}</span>
                 <span className="text-gray-400 flex items-center">🪨 {uiState.stone}</span>
                 <span className="text-red-400 flex items-center">🍖 {uiState.food}</span>
                 <span className="text-purple-400 flex items-center">🔮 {uiState.rare_ore}</span>
                 <span className="text-gray-200 flex items-center">🧶 {uiState.wool}</span>
             </div>
             <div className="flex flex-col text-xs text-blue-300">
                <span>{uiState.weather.toUpperCase()}</span>
                {uiState.activeEvent !== 'none' && <span className="text-yellow-300 animate-pulse font-bold">! {uiState.activeEvent.toUpperCase()} !</span>}
                {uiState.nightEvent === 'blood_moon' && <span className="text-red-500 font-black animate-pulse">LUNE DE SANG</span>}
                {uiState.nightEvent === 'full_moon' && <span className="text-purple-400 font-black animate-pulse">PLEINE LUNE</span>}
             </div>
          </div>
          
          <div className="bg-black/50 p-2 rounded text-center backdrop-blur-sm border border-gray-700">
              <div className="text-xs text-gray-400 uppercase tracking-widest">{uiState.isNight ? 'SURVIVRE' : 'PRÉPARATION'}</div>
              <div className={`text-2xl font-mono font-bold ${uiState.timeLeft < 60 && !uiState.isNight ? 'text-red-500 animate-pulse' : 'text-white'}`}>
                  {Math.floor(uiState.timeLeft / 60)}:{(uiState.timeLeft % 60).toString().padStart(2, '0')}
              </div>
          </div>
      </div>

      {/* Narratif central */}
      <div className="absolute top-24 left-1/2 -translate-x-1/2 p-2 bg-black/60 rounded text-xs text-blue-200 italic max-w-[90%] text-center pointer-events-none backdrop-blur-sm border border-blue-900/30">
         {uiState.narrative}
      </div>

      {/* Status Effects List (Bottom Left) */}
      <div className="absolute bottom-32 left-4 flex flex-col gap-1 pointer-events-none">
          {uiState.gameMode === 'hardcore' && <div className="text-red-500 font-bold bg-black/50 px-1 text-[10px]">MODE HARDCORE</div>}
          {uiState.statusEffects.map((effect, i) => (
              <div key={i} className="bg-red-900/80 text-red-200 px-2 py-1 rounded text-xs font-bold animate-pulse border border-red-700">
                  ⚠️ {effect}
              </div>
          ))}
          {gameState.current.player.activeBuffs.map((b, i) => (
              <div key={`buff-${i}`} className="bg-green-900/80 text-green-200 px-2 py-1 rounded text-xs font-bold border border-green-700">
                  ⚡ {b.type.toUpperCase()}
              </div>
          ))}
      </div>

      {/* PRODUCE INSPECTION POPUP */}
      {uiState.inspectingProduce && (
          <div className="absolute bottom-4 left-40 z-50 bg-gray-900/95 border border-green-500 p-3 rounded-xl shadow-2xl w-48 text-center flex flex-col gap-2 pointer-events-auto">
              <div className="font-bold text-green-400 flex items-center justify-center gap-2 text-sm border-b border-gray-700 pb-1">
                  <span className="text-2xl">{SEEDS[uiState.inspectingProduce].icon}</span>
                  {SEEDS[uiState.inspectingProduce].name}
              </div>
              <div className="text-[10px] text-gray-300 flex flex-col gap-1 text-left">
                  <div className="text-red-300">🍖 Nourriture: +{SEEDS[uiState.inspectingProduce].hungerRestore}</div>
                  {SEEDS[uiState.inspectingProduce].hydrationRestore && (
                      <div className="text-blue-300">💧 Eau: {SEEDS[uiState.inspectingProduce].hydrationRestore > 0 ? '+' : ''}{SEEDS[uiState.inspectingProduce].hydrationRestore}</div>
                  )}
                  {SEEDS[uiState.inspectingProduce].buff && (
                      <div className="bg-green-900/50 p-1 rounded border border-green-800">
                          <span className="text-yellow-300 font-bold block">{SEEDS[uiState.inspectingProduce].buff.label}</span>
                          <span className="italic">{SEEDS[uiState.inspectingProduce].buff.desc}</span>
                          <div className="text-gray-400 mt-1">Durée: {SEEDS[uiState.inspectingProduce].buff.duration / 60}s</div>
                      </div>
                  )}
              </div>
              <div className="flex gap-2 mt-1">
                  <button onClick={() => eatProduce(uiState.inspectingProduce!)} className="flex-1 bg-green-700 hover:bg-green-600 text-white text-xs py-1 rounded">Manger</button>
                  <button onClick={() => setUiState(p => ({...p, inspectingProduce: null}))} className="flex-1 bg-gray-700 hover:bg-gray-600 text-white text-xs py-1 rounded">Retour</button>
              </div>
          </div>
      )}

      {/* SEED BAG UI */}
      <div className="absolute bottom-4 left-4 bg-gray-900/90 p-2 rounded-xl border border-gray-700 pointer-events-auto shadow-xl w-32 flex flex-col gap-2">
          <div className="text-[10px] text-gray-400 text-center font-bold border-b border-gray-700 pb-1">SAC À GRAINES</div>
          <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">
              <div className="col-span-2 text-[9px] text-yellow-500 bg-black/30 px-1">PLANTER (Selec)</div>
              {Object.keys(uiState.seedBag.seeds).map((seedKey) => {
                  const s = seedKey as SeedType;
                  if (uiState.seedBag.seeds[s] <= 0 && uiState.gameMode !== 'dev' && s !== 'wheat') return null; // Hide empty seeds except wheat
                  return (
                      <button 
                        key={`seed-${s}`}
                        onClick={() => setUiState(p => ({...p, selectedSeed: s}))}
                        className={`flex flex-col items-center bg-gray-800 p-1 rounded border ${uiState.selectedSeed === s ? 'border-green-500' : 'border-gray-600'}`}
                      >
                          <span className="text-lg">{SEEDS[s].icon}</span>
                          <span className="text-[8px] text-gray-300">x{uiState.seedBag.seeds[s]}</span>
                      </button>
                  );
              })}
              
              <div className="col-span-2 text-[9px] text-green-500 bg-black/30 px-1 mt-1">RÉCOLTES (Insp)</div>
              {Object.keys(uiState.seedBag.produce).map((seedKey) => {
                  const s = seedKey as SeedType;
                  if (uiState.seedBag.produce[s] <= 0) return null;
                  return (
                      <button 
                        key={`food-${s}`}
                        onClick={() => setUiState(p => ({...p, inspectingProduce: s}))}
                        className="flex flex-col items-center bg-gray-800 p-1 rounded border border-gray-600 hover:bg-gray-700 active:scale-95"
                      >
                          <span className="text-lg">{SEEDS[s].icon}</span>
                          <span className="text-[8px] text-gray-300">x{uiState.seedBag.produce[s]}</span>
                      </button>
                  );
              })}
          </div>
      </div>

      {/* RIGHT SIDE MENU BUTTONS */}
      <div className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col gap-3 pointer-events-auto">
             <button onClick={() => setUiState(p => ({...p, shopOpen: !p.shopOpen, buildMenuOpen: false}))} className="w-14 h-14 rounded-full bg-purple-700 border-2 border-purple-500 flex items-center justify-center text-2xl shadow-lg active:scale-95 relative hover:bg-purple-600 transition-colors">
                🛒
                {uiState.activeEvent === 'cache' && <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full"></div>}
             </button>

             <button onClick={handleInteract} className="w-14 h-14 rounded-full bg-green-700 border-4 border-green-500 flex items-center justify-center text-2xl shadow-lg active:scale-95 hover:bg-green-600 transition-colors">
                ⛏️
             </button>

             <button onClick={() => setUiState(p => ({...p, buildMenuOpen: !p.buildMenuOpen, shopOpen: false, selectedBuild: null, deleteMode: false}))} className={`w-14 h-14 rounded-full border-4 flex items-center justify-center text-2xl shadow-lg active:scale-95 transition-colors ${uiState.buildMenuOpen ? 'bg-yellow-600 border-yellow-400' : 'bg-blue-700 border-blue-500 hover:bg-blue-600'}`}>
                {uiState.buildMenuOpen ? '❌' : '🔨'}
             </button>
      </div>

      {/* MINECRAFT STYLE TOOLBAR */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2 p-2 bg-gray-900/90 rounded-xl border border-gray-700 pointer-events-auto shadow-2xl">
          {/* Weapons */}
          {gameState.current.player.weapons.map((w, i) => 
              renderToolbarSlot(i, <span className="text-2xl">{w.type === 'pistol' ? '🔫' : w.type === 'shotgun' ? '💥' : w.type === 'smg' ? '🖊️' : '🔭'}</span>, uiState.activeSlotIndex === i, w.name)
          )}
          
          {/* Food */}
          {renderToolbarSlot(gameState.current.player.weapons.length, <span className="text-2xl">🍗</span>, uiState.activeSlotIndex === gameState.current.player.weapons.length, `${uiState.food}`)}
          
          {/* Canteen */}
          {renderToolbarSlot(gameState.current.player.weapons.length + 1, 
            <div className="flex flex-col items-center">
                <span className="text-xl">💧</span>
                <span className="text-[8px] font-mono">{uiState.canteen.current}/{uiState.canteen.max}L</span>
            </div>, 
            uiState.activeSlotIndex === gameState.current.player.weapons.length + 1, 
            uiState.canteen.isDirty ? "Sale" : "Eau"
          )}
      </div>

      {/* Build Menu */}
      {uiState.buildMenuOpen && (
          <div className="absolute inset-0 bg-black/80 z-40 flex items-center justify-center p-4 pointer-events-auto">
              <div className="bg-gray-800 w-full max-w-3xl max-h-[80vh] overflow-y-auto rounded-xl border border-gray-600 p-4 relative">
                  <div className="flex justify-between items-center mb-4">
                      <div className="flex gap-2">
                          <button 
                            onClick={() => setUiState(p => ({...p, deleteMode: !p.deleteMode, buildMenuOpen: false}))}
                            className={`px-4 py-2 rounded font-bold flex items-center gap-2 ${uiState.deleteMode ? 'bg-red-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
                          >
                            🗑️ Mode Démolition
                          </button>
                      </div>
                      <button 
                        onClick={() => setUiState(p => ({...p, buildMenuOpen: false}))}
                        className="px-4 py-2 bg-red-600 hover:bg-red-500 rounded text-white font-bold shadow-lg"
                      >
                        Arrêter de construire
                      </button>
                  </div>
                  
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-4 mt-2">
                    {BUILDINGS.map((b) => (
                        <button key={b.type} onClick={() => setUiState(p => ({...p, selectedBuild: b, buildMenuOpen: false, deleteMode: false}))} className="bg-gray-700 hover:bg-gray-600 p-2 rounded-lg flex flex-col items-center gap-1 border border-gray-600 active:scale-95 transition-transform">
                            <div className="text-3xl">{b.icon}</div>
                            <div className="font-bold text-xs text-center">{b.name}</div>
                            <div className="flex flex-wrap justify-center gap-1 text-[9px] font-mono bg-black/30 px-1 rounded">
                                <span className={uiState.wood >= b.cost.wood ? 'text-green-400' : 'text-red-400'}>{b.cost.wood} Bois</span>
                                <span className={uiState.stone >= b.cost.stone ? 'text-gray-300' : 'text-red-400'}>{b.cost.stone} Pierre</span>
                                {b.cost.rare_ore && <span className={uiState.rare_ore >= b.cost.rare_ore ? 'text-purple-400' : 'text-red-400'}>{b.cost.rare_ore}🔮</span>}
                            </div>
                        </button>
                    ))}
                  </div>
              </div>
          </div>
      )}

      {/* Shop Menu */}
      {uiState.shopOpen && (
          <div className="absolute inset-0 bg-black/80 z-40 flex items-center justify-center p-4 pointer-events-auto">
              <div className="bg-gray-800 w-full max-w-md rounded-xl border border-purple-600 p-6 flex flex-col gap-4 text-center shadow-2xl">
                  <div className="flex justify-between items-center border-b border-gray-700 pb-2">
                      <button onClick={() => setUiState(p => ({...p, shopTab: 'general'}))} className={`px-4 py-2 rounded ${uiState.shopTab === 'general' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:bg-gray-700'}`}>Général</button>
                      <button onClick={() => setUiState(p => ({...p, shopTab: 'seeds'}))} className={`px-4 py-2 rounded ${uiState.shopTab === 'seeds' ? 'bg-green-600 text-white' : 'text-gray-400 hover:bg-gray-700'}`}>Graines</button>
                  </div>
                  <p className="text-gray-400 text-xs">Argent: {uiState.money}$ | Laine: {uiState.wool}</p>
                  
                  {uiState.shopTab === 'general' && (
                      <div className="flex flex-col gap-2">
                        <button onClick={() => buyUpgrade('damage')} className="bg-gray-700 p-3 rounded flex justify-between items-center hover:bg-gray-600">
                            <div className="text-left"><div className="font-bold text-red-400">Dégâts +20%</div></div>
                            <div className="font-bold text-yellow-400">200$</div>
                        </button>

                        <button onClick={() => buyUpgrade('health')} className="bg-gray-700 p-3 rounded flex justify-between items-center hover:bg-gray-600">
                            <div className="text-left"><div className="font-bold text-green-400">Santé Max +50</div></div>
                            <div className="font-bold text-yellow-400">200$</div>
                        </button>

                        <button onClick={() => buyUpgrade('fur_coat')} disabled={uiState.hasFurCoat} className={`p-3 rounded flex justify-between items-center ${uiState.hasFurCoat ? 'bg-green-800' : 'bg-blue-900 hover:bg-blue-800'}`}>
                            <div className="text-left">
                                <div className="font-bold text-white">Manteau Fourrure</div>
                                <div className="text-xs text-blue-200">{uiState.hasFurCoat ? 'En stock' : 'Anti-Froid'}</div>
                            </div>
                            <div className="font-bold text-white text-xs text-right">200$ <br/> 5 Laine</div>
                        </button>

                        <button onClick={() => buyUpgrade('weapon_level')} className="bg-gray-900 border border-purple-500 p-3 rounded flex justify-between items-center hover:bg-gray-800">
                            <div className="text-left">
                                <div className="font-bold text-purple-400">FORGER ARMES V2</div>
                                <div className="text-xs text-gray-400">Dégâts Massifs</div>
                            </div>
                            <div className="font-bold text-purple-300">1000$ + 2🔮</div>
                        </button>
                      </div>
                  )}

                  {uiState.shopTab === 'seeds' && (
                      <div className="flex flex-col gap-2 overflow-y-auto max-h-60 pr-1 custom-scrollbar">
                          {Object.keys(SEEDS).sort((a,b) => SEEDS[a as SeedType].cost - SEEDS[b as SeedType].cost).map((k) => {
                              const s = SEEDS[k as SeedType];
                              return (
                                <button key={k} onClick={() => buySeed(k as SeedType)} className="bg-gray-700 p-2 rounded flex justify-between items-center hover:bg-gray-600 border border-gray-600">
                                    <div className="flex items-center gap-2">
                                        <span className="text-2xl">{s.icon}</span>
                                        <div className="text-left">
                                            <div className="font-bold text-green-400">{s.name}</div>
                                            <div className="text-[9px] text-gray-300 max-w-[150px]">{s.desc}</div>
                                            {s.buff && <div className="text-[9px] text-yellow-300 font-bold">Buff: {s.buff.label}</div>}
                                        </div>
                                    </div>
                                    <div className="font-bold text-yellow-400 whitespace-nowrap">{s.cost}$</div>
                                </button>
                              );
                          })}
                      </div>
                  )}

                  <button onClick={() => setUiState(p => ({...p, shopOpen: false}))} className="mt-4 py-2 bg-gray-600 rounded hover:bg-gray-500">Fermer</button>
              </div>
          </div>
      )}

      {/* Game Over */}
      {uiState.gameOver && (
        <div className="absolute inset-0 bg-black/95 flex flex-col items-center justify-center z-50 p-4 pointer-events-auto">
            <h2 className="text-6xl font-black text-red-600 mb-2">MORT</h2>
            <p className="text-2xl text-gray-400 mb-8">Jours: {uiState.day} | Score: {uiState.money}$</p>
            <div className="flex gap-4">
                <button onClick={() => setView('menu')} className="px-8 py-4 bg-gray-200 text-black rounded-full font-bold text-xl hover:bg-white border-b-4 border-gray-400 active:border-0 active:translate-y-1">
                    MENU PRINCIPAL
                </button>
            </div>
        </div>
      )}
    </div>
  );
};

export default App;