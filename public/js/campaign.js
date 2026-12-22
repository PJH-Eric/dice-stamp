// 闖關的規模與難度對照：畫面、紀錄、關卡產生器與測試共用，不要在別處另寫數字
export const WORLDS = [1, 2, 3, 4, 5];
export const PER_WORLD = 100;             // 每個世界（難度）的關卡數
export const SEG_SIZE = 10;               // 每 10 關一段，最後一關是大印章關
export const SEGS = PER_WORLD / SEG_SIZE;
export const TOTAL_LEVELS = WORLDS.length * PER_WORLD;
export const UNLOCK_AT = 30;              // 過完上一個世界第幾關開放下一個

// 第 N 個世界就是第 N 段難度（和 generator.js 的 DIFFICULTIES 同順序）
export const WORLD_DIFF = { 1: 'tiny', 2: 'easy', 3: 'normal', 4: 'hard', 5: 'myth' };
// 每段難度的最佳步數範圍，世界之間不重疊
export const STEP_RANGE = { tiny: [2, 5], easy: [6, 10], normal: [11, 16], hard: [17, 24], myth: [25, 40] };
