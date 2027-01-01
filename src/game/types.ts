export type CameraMode = 'cockpit' | 'chase' | 'orbit';

export type GamePhase = 'title' | 'playing' | 'paused' | 'completed';

export interface RouteStop {
  id: number;
  nameBn: string;
  nameEn: string;
  z: number;
  fareFromStart: number;
  landmarkNote: string;
}

/**
 * Full Dhaka -> Mirpur -> Savar -> Ashulia -> Sirajganj -> Rangpur -> Dinajpur route.
 * Total length: 28,800 m. At rural average ~16 m/s (57.6 km/h) plus stops, a full run takes ~30 minutes.
 */
export const ROUTE_STOPS: RouteStop[] = [
  { id: 0, nameBn: 'ঢাকা', nameEn: 'Dhaka', z: 0, fareFromStart: 0, landmarkNote: 'গাবতলী স্ট্যান্ড' },
  { id: 1, nameBn: 'মিরপুর', nameEn: 'Mirpur', z: 2400, fareFromStart: 25, landmarkNote: 'মিরপুর ১০ মোড়' },
  { id: 2, nameBn: 'হেমায়েতপুর', nameEn: 'Hemayetpur', z: 4800, fareFromStart: 40, landmarkNote: 'হেমায়েতপুর বাজার' },
  { id: 3, nameBn: 'সাভার', nameEn: 'Savar', z: 7200, fareFromStart: 55, landmarkNote: 'সাভার বাসস্ট্যান্ড' },
  { id: 4, nameBn: 'আশুলিয়া', nameEn: 'Ashulia', z: 10200, fareFromStart: 85, landmarkNote: 'আশুলিয়া বাজার' },
  { id: 5, nameBn: 'টাঙ্গাইল মোড়', nameEn: 'Tangail Crossing', z: 13800, fareFromStart: 140, landmarkNote: 'এলেঙ্গা মোড়' },
  { id: 6, nameBn: 'সিরাজগঞ্জ', nameEn: 'Sirajganj', z: 17200, fareFromStart: 190, landmarkNote: 'হাটিকুমরুল মোড়' },
  { id: 7, nameBn: 'বগুড়া মোড়', nameEn: 'Bogura Stand', z: 20400, fareFromStart: 250, landmarkNote: 'শেরপুর বাসস্ট্যান্ড' },
  { id: 8, nameBn: 'রংপুর', nameEn: 'Rangpur', z: 23800, fareFromStart: 310, landmarkNote: 'মডার্ন মোড়' },
  { id: 9, nameBn: 'দিনাজপুর', nameEn: 'Dinajpur', z: 28800, fareFromStart: 420, landmarkNote: 'কলেজ মোড় টার্মিনাল' },
];

export const TOTAL_ROUTE_LENGTH = ROUTE_STOPS[ROUTE_STOPS.length - 1].z;
export const MAX_PASSENGERS = 35;

export interface TeaStallVariant {
  id: number;
  nameBn: string;
  roofColor: string;
  wallColor: string;
  awningColor: string;
  roofStyle: 'tin' | 'thatch' | 'tarpaulin';
  benchCount: number;
  elderCount: number;
  hasBiscuitRack: boolean;
  hasBananaBunch: boolean;
  accentColor: string;
}

/** 20 distinct Bangladeshi rural tea stall variants spawned randomly along the route. */
export const TEA_STALL_VARIANTS: TeaStallVariant[] = [
  { id: 0, nameBn: 'করিম চা স্টল', roofColor: '#7b878a', wallColor: '#4c7563', awningColor: '#b94836', roofStyle: 'tin', benchCount: 2, elderCount: 2, hasBiscuitRack: true, hasBananaBunch: true, accentColor: '#e2a341' },
  { id: 1, nameBn: 'মামার চা দোকান', roofColor: '#9e8455', wallColor: '#c9a66b', awningColor: '#2d689b', roofStyle: 'thatch', benchCount: 2, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: false, accentColor: '#d96b38' },
  { id: 2, nameBn: 'বটতলা টি স্টল', roofColor: '#6f7378', wallColor: '#8d5b3e', awningColor: '#2e7d52', roofStyle: 'tin', benchCount: 3, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: true, accentColor: '#e8c45f' },
  { id: 3, nameBn: 'ভাই ভাই চা ঘর', roofColor: '#886552', wallColor: '#3d5e7a', awningColor: '#c9882f', roofStyle: 'tarpaulin', benchCount: 2, elderCount: 2, hasBiscuitRack: false, hasBananaBunch: true, accentColor: '#e55c42' },
  { id: 4, nameBn: 'রহিম মিয়ার টং', roofColor: '#9c8353', wallColor: '#7f5e42', awningColor: '#9b3a3a', roofStyle: 'thatch', benchCount: 1, elderCount: 2, hasBiscuitRack: true, hasBananaBunch: false, accentColor: '#f0b84e' },
  { id: 5, nameBn: 'মায়ের দোয়া টি কর্নার', roofColor: '#6b7d85', wallColor: '#9d6b47', awningColor: '#1f6e8c', roofStyle: 'tin', benchCount: 2, elderCount: 2, hasBiscuitRack: true, hasBananaBunch: true, accentColor: '#7ec17d' },
  { id: 6, nameBn: 'আড্ডা চা স্টল', roofColor: '#7c6f60', wallColor: '#5c4e43', awningColor: '#d3612f', roofStyle: 'tarpaulin', benchCount: 3, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: false, accentColor: '#ebd07a' },
  { id: 7, nameBn: 'জলিলের চায়ের দোকান', roofColor: '#80888d', wallColor: '#2c6b5a', awningColor: '#aa3f35', roofStyle: 'tin', benchCount: 2, elderCount: 2, hasBiscuitRack: false, hasBananaBunch: true, accentColor: '#e79e3b' },
  { id: 8, nameBn: 'সোনার বাংলা টি স্টল', roofColor: '#967c4e', wallColor: '#b58d52', awningColor: '#217549', roofStyle: 'thatch', benchCount: 2, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: true, accentColor: '#d83f37' },
  { id: 9, nameBn: 'নদী পাড় চা ঘর', roofColor: '#657275', wallColor: '#486a80', awningColor: '#d48d33', roofStyle: 'tin', benchCount: 2, elderCount: 2, hasBiscuitRack: true, hasBananaBunch: false, accentColor: '#9ad0cb' },
  { id: 10, nameBn: 'কাকার স্পেশাল চা', roofColor: '#8d7253', wallColor: '#7a4f38', awningColor: '#2f65a3', roofStyle: 'tarpaulin', benchCount: 2, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: true, accentColor: '#f2ca5c' },
  { id: 11, nameBn: 'গ্রাম্য মালাই চা', roofColor: '#758082', wallColor: '#8e7152', awningColor: '#c25134', roofStyle: 'tin', benchCount: 2, elderCount: 2, hasBiscuitRack: true, hasBananaBunch: false, accentColor: '#e8b95c' },
  { id: 12, nameBn: 'বন্ধু চা স্টল', roofColor: '#9a8150', wallColor: '#3f6a52', awningColor: '#cf7429', roofStyle: 'thatch', benchCount: 2, elderCount: 2, hasBiscuitRack: false, hasBananaBunch: true, accentColor: '#e8d284' },
  { id: 13, nameBn: 'সাতরাস্তার চা দোকান', roofColor: '#70777c', wallColor: '#5c524b', awningColor: '#8d3636', roofStyle: 'tin', benchCount: 3, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: true, accentColor: '#f1c25a' },
  { id: 14, nameBn: 'বিসমিল্লাহ টি স্টল', roofColor: '#8a6f51', wallColor: '#2f5d62', awningColor: '#d9913b', roofStyle: 'tarpaulin', benchCount: 2, elderCount: 2, hasBiscuitRack: true, hasBananaBunch: false, accentColor: '#81c784' },
  { id: 15, nameBn: 'নানার চা ঘর', roofColor: '#9b8358', wallColor: '#6f513c', awningColor: '#2a6f97', roofStyle: 'thatch', benchCount: 2, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: true, accentColor: '#e7a948' },
  { id: 16, nameBn: 'পলাশতলা টি স্টল', roofColor: '#6c797b', wallColor: '#8f4739', awningColor: '#d9a441', roofStyle: 'tin', benchCount: 2, elderCount: 2, hasBiscuitRack: true, hasBananaBunch: false, accentColor: '#4c9a68' },
  { id: 17, nameBn: 'আলিফ চা ও পান', roofColor: '#7b6c5a', wallColor: '#4d6f49', awningColor: '#b74d35', roofStyle: 'tarpaulin', benchCount: 2, elderCount: 2, hasBiscuitRack: false, hasBananaBunch: true, accentColor: '#efd069' },
  { id: 18, nameBn: 'মসজিদ মোড় টি স্টল', roofColor: '#747f84', wallColor: '#b59d76', awningColor: '#21704d', roofStyle: 'tin', benchCount: 2, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: true, accentColor: '#c97b32' },
  { id: 19, nameBn: 'উত্তরবঙ্গ চা ঘর', roofColor: '#8f7951', wallColor: '#5c4138', awningColor: '#2d6888', roofStyle: 'thatch', benchCount: 3, elderCount: 3, hasBiscuitRack: true, hasBananaBunch: false, accentColor: '#e8b34c' },
];

export const BOARDING_LINES_BY_DEST: Record<number, string[]> = {
  1: ['ভাই, মিরপুর যাবেন?', 'মিরপুর ১০ পর্যন্ত নেবেন?', 'ভাই, মিরপুর নামবো।'],
  2: ['ভাই, হেমায়েতপুর নামবো।', 'হেমায়েতপুর বাজারে নামায়ে দিয়েন।'],
  3: ['ভাই, সাভার পর্যন্ত নেবেন?', 'সাভার যাবেন নাকি ওস্তাদ?', 'ভাই, সাভার স্ট্যান্ডে নামবো।'],
  4: ['ভাই, আশুলিয়া পর্যন্ত নেবেন?', 'সাভার/আশুলিয়া যাবেন?', 'আশুলিয়া বাজারে নামায়ে দিয়েন।'],
  5: ['ওস্তাদ, টাঙ্গাইল মোড়ে নামবো।', 'ভাই, এলেঙ্গা মোড় যাবেন?'],
  6: ['ভাই, সিরাজগঞ্জ নামবো।', 'ভাই, সিরাজগঞ্জ যাবেন?', 'ওস্তাদ, হাটিকুমরুল মোড়ে নামবো।'],
  7: ['ভাই, বগুড়া মোড়ে নামবো।', 'শেরপুর স্ট্যান্ড পর্যন্ত নেবেন?'],
  8: ['ভাই, রংপুর যাবেন?', 'রংপুর মডার্ন মোড় যাইবেন?', 'ভাই, রংপুর কয় টাকা ভাড়া?'],
  9: ['দিনাজপুর যাবেন?', 'ভাই, দিনাজপুর পর্যন্ত যাবো।', 'দিনাজপুর কলেজ মোড় নামায়ে দিয়েন।'],
};

export const ALIGHTING_LINES: string[] = [
  'ওস্তাদ, এইখানে নামায়ে দেন!',
  'ভাই, একটু থামান, নামবো।',
  'ধন্যবাদ ভাই, সাবধানে চালায়েন।',
  'এই মোড়ে নামবো, সাইড চাপেন।',
];

export const ROUGH_ROAD_LINES: string[] = [
  'আস্তে চালাও!',
  'ওস্তাদ, একটু আস্তে চালান, গর্ত আছে!',
  'আরে ভাই, মাথায় বাড়ি লাগলো তো!',
  'আস্তে চালাও ভাই, কোমর ভাঙবো!',
  'দেইখা চালান ওস্তাদ, রাস্তা ভাঙা!',
];

export const COLLISION_LINES: string[] = [
  'ওস্তাদ, গাড়ি লাগাইয়া দিলেন!',
  'ভাই, মানুষ বাঁচান!',
  'আস্তে চালাও! ধাক্কা লাগলো তো!',
  'আরে গেলো রে! দেইখা চালান!',
];

export const HAIL_LINES: string[] = [
  'ভাই, দাঁড়ান!',
  'ওস্তাদ, একটু ধরেন!',
  'ভাই, থামান, উঠবো!',
  'এই ওস্তাদ, সাইড চাপেন, উঠবো!',
];

export const HAIL_MISSED_LINES: string[] = [
  'ধুর! দাঁড়াইলো না!',
  'ওস্তাদ, দেইখাও চইলা গেলো!',
  'আরে ভাই, থামাইলেন না কেন!',
];

export const URGING_LINES: Record<1 | 2 | 3, string[]> = {
  1: ['ভাই, গাড়ি ছাড়বেন কবে?', 'ওস্তাদ, আর দেরি কইরেন না।'],
  2: ['ওস্তাদ, আর কতক্ষণ দাঁড়ায়া থাকবেন?', 'ভাই, কতক্ষণ আর বসায় রাখবেন?'],
  3: ['ভাই, গাড়ি ছাড়েন নইলে অন্য বাসে উঠুম!', 'ধুর! আর বসে থাকা যায় না, ছাড়েন!'],
};

export const HELPER_CALL_LINES: string[] = [
  'সাভার, আশুলিয়া, সিরাজগঞ্জ, রংপুর, দিনাজপুর!',
  'ওস্তাদ, বামে জায়গা আছে, উঠেন ভাই!',
  'আইসেন ভাই, সিট খালি আছে, রংপুর-দিনাজপুর!',
  'ওস্তাদ, সামনে খালি, টান দেন!',
];

export type CaptionTone = 'normal' | 'bump' | 'urge1' | 'urge2' | 'urge3' | 'helper';

export interface ActiveCaption {
  id: number;
  speakerBn: string;
  textBn: string;
  tone: CaptionTone;
}

export interface HudSnapshot {
  phase: GamePhase;
  cameraMode: CameraMode;
  speedKmh: number;
  gear: 'D' | 'R' | 'N';
  reverse: boolean;
  doorOpen: boolean;
  hornActive: boolean;
  steerAngle: number; // -1..1
  passengerCount: number;
  waitingAtStop: number;
  totalFareEarned: number;
  totalPassengersCarried: number;
  distanceMeters: number;
  currentStopNameBn: string;
  nextStopNameBn: string;
  distanceToNextStopMeters: number;
  atStopIndex: number | null;
  progressRatio: number; // 0..1
  patience: number; // 0..100
  urgeStage: 0 | 1 | 2 | 3;
  satisfaction: number; // 0..100
  muted: boolean;
  nightMode: boolean;
  headlightsOn: boolean;
  caption: ActiveCaption | null;
  elapsedSeconds: number;
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. 1 (right)
  reverse: boolean;
  horn: boolean;
}
