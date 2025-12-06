
export type Vector2 = {
  x: number;
  y: number;
};

export type EntityType = 
  'player' | 'zombie' | 'tree' | 'rock' | 'bullet' | 'particle' | 'loot' | 'animal' |
  'wall_wood' | 'wall_stone' | 'wall_iron' | 'wall_obsidian' |
  'door_wood' | 'door_iron' |
  'spikes_wood' | 'spikes_iron' |
  'turret_basic' | 'turret_sniper' | 'turret_flame' | 'turret_laser' |
  'healer' | 'lamp' | 'floodlight' | 'marmite' |
  'mine' | 'decoy' | 'radar' | 'farm_plot' |
  'meteorite_rock' | 'tornado' | 'water_tile';

export interface Entity {
  id: string;
  type: EntityType;
  pos: Vector2;
  size: number;
  color: string;
  health: number;
  maxHealth: number;
  rotation?: number; 
}

export type WeaponType = 'pistol' | 'shotgun' | 'smg' | 'sniper';

export interface Weapon {
  type: WeaponType;
  name: string;
  damage: number;
  cooldown: number; 
  speed: number;
  range: number;
  color: string;
  spread: number;
  count: number;
  level: number; // Upgrade level
}

export type SeedType = 
  'wheat' | 'corn' | 'potato' | 'carrot' | 
  'tomato' | 'melon' | 'pumpkin' | 'chili' | 
  'garlic' | 'mint' | 'coffee' | 'blueberry' | 
  'lavender' | 'golden_root';

export type BuffType = 'speed' | 'damage' | 'defense' | 'regen' | 'light';

export interface Player extends Entity {
  type: 'player';
  inventory: {
    wood: number;
    stone: number;
    iron: number; 
    food: number; // Generic food (canned/meat)
    rare_ore: number;
    wool: number;
  };
  seedBag: {
    seeds: Record<SeedType, number>;
    produce: Record<SeedType, number>;
  };
  stats: {
    damageMult: number;
    maxHpMult: number;
    speedMult: number;
  };
  activeBuffs: { type: BuffType; timer: number }[];
  canteen: {
    current: number; // Liters 0-5
    max: number;
    isDirty: boolean;
  };
  statusEffects: string[]; // List of active effect names
  hasFurCoat: boolean;
  money: number;
  hunger: number; // 0-100
  thirst: number; // 0-100
  weapons: Weapon[];
  currentWeaponIndex: number; // -1 if no weapon selected
  weaponCooldown: number;
  stunTimer: number; // Frames remaining for stun
}

export interface Zombie extends Entity {
  type: 'zombie';
  variant: 'normal' | 'tank' | 'sprinter' | 'boss' | 'exploder' | 'werewolf';
  speed: number;
  damage: number;
}

export interface Animal extends Entity {
  type: 'animal';
  variant: 'cow' | 'sheep';
  moveTimer: number;
  targetPos: Vector2;
}

export interface Tornado extends Entity {
  type: 'tornado';
  lifeTime: number;
  angle: number;
}

export interface LootDrop extends Entity {
  type: 'loot';
  weaponType?: WeaponType;
  resourceType?: 'food' | 'money' | 'rare_ore' | 'wool';
  amount?: number;
  lifeTime: number;
}

export interface ResourceNode extends Entity {
  type: 'tree' | 'rock' | 'meteorite_rock';
  resourceAmount: number;
  details?: number; // Used for tree randomness
}

export interface Decoration {
  id: string;
  type: 'grass' | 'flower' | 'pebble';
  pos: Vector2;
  size: number;
  color: string;
}

export interface Building extends Entity {
  type: EntityType; 
  range?: number; 
  cooldown?: number; 
  maxCooldown?: number;
  // Farming specific
  growth?: number;
  water?: number;
  currentSeed?: SeedType;
  timeWithoutWater?: number; // Frames since water hit 0
  isDead?: boolean;
}

export interface Bullet extends Entity {
  type: 'bullet';
  velocity: Vector2;
  damage: number;
  lifeTime: number;
}

export interface Particle extends Entity {
  type: 'particle';
  velocity: Vector2;
  lifeTime: number;
  alpha: number;
}

export type WeatherType = 'sun' | 'rain' | 'snow' | 'storm' | 'drought';

export type GameEventType = 
  'none' | 'flu' | 'mold' | 'pests' | 'thieves' | 'infection' | // Bad
  'fertility' | 'abundance' | 'cache' | 'adrenaline'; // Good

export type NightEventType = 'none' | 'full_moon' | 'blood_moon';

export type GameMode = 'normal' | 'hardcore' | 'dev';
export type ViewState = 'menu' | 'game' | 'wiki';

// Slot types for toolbar
export type SlotType = 'weapon' | 'food' | 'canteen';

export interface GameState {
  mode: GameMode;
  player: Player;
  zombies: Zombie[];
  animals: Animal[];
  resources: ResourceNode[];
  buildings: Building[];
  bullets: Bullet[];
  particles: Particle[];
  decorations: Decoration[];
  loot: LootDrop[];
  tornados: Tornado[];
  waterTiles: Entity[]; // For rivers
  day: number;
  timeOfDay: number; // 0 to 1
  isNight: boolean;
  nightEvent: NightEventType;
  weather: WeatherType;
  weatherTimer: number; 
  forecast: WeatherType;
  activeEvent: GameEventType;
  eventTimer: number; // Duration of active event in frames
  score: number;
  gameOver: boolean;
  narrative: string;
}

export interface BuildDefinition {
  type: EntityType;
  name: string;
  cost: { wood: number; stone: number; money?: number; rare_ore?: number };
  icon: string;
  desc: string;
}
