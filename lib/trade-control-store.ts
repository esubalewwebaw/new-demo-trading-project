// Trade control store - persists trade modes to a JSON file in the app
// Falls back to in-memory cache if file system fails (for Vercel serverless)

import fs from 'fs';
import path from 'path';

const STORE_FILE = path.join(process.cwd(), '.trade-control-store.json');

// In-memory fallback cache (using let to allow reassignment)
let memoryCache: { [userId: string]: 'auto' | 'win' | 'lose' } = {};

interface TradeControlStore {
  [userId: string]: 'auto' | 'win' | 'lose';
}

// Initialize the store file if it doesn't exist
function initializeStore() {
  try {
    if (!fs.existsSync(STORE_FILE)) {
      fs.writeFileSync(STORE_FILE, JSON.stringify({}, null, 2));
      console.log('[v0] Created trade control store file at:', STORE_FILE);
    } else {
      // Sync existing file to memory cache on init
      try {
        const content = fs.readFileSync(STORE_FILE, 'utf-8');
        const parsed = JSON.parse(content);
        Object.assign(memoryCache, parsed);
        console.log('[v0] Synced', Object.keys(parsed).length, 'trade modes to memory cache');
      } catch (err) {
        console.log('[v0] Could not sync file to cache on init:', err);
      }
    }
  } catch (error) {
    console.error('[v0] Error initializing store:', error);
    console.log('[v0] Using in-memory cache for trade control');
  }
}

// Read the store from file
export function readTradeControlStore(): TradeControlStore {
  try {
    if (!fs.existsSync(STORE_FILE)) {
      initializeStore();
    }
    const content = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(content);
    console.log('[v0] Read trade control store from file:', Object.keys(parsed).length, 'entries');
    // Also sync to memory cache
    Object.assign(memoryCache, parsed);
    return parsed;
  } catch (error) {
    console.error('[v0] Error reading trade control store file:', error);
    console.log('[v0] Using in-memory cache instead');
    return memoryCache;
  }
}

// Write the store to file
export function writeTradeControlStore(store: TradeControlStore) {
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2));
    console.log('[v0] Successfully saved trade control store to file');
    // Also sync to memory cache
    Object.assign(memoryCache, store);
  } catch (error) {
    console.error('[v0] Error writing trade control store to file:', error);
    console.log('[v0] Storing in memory cache instead');
    // Fall back to memory
    Object.assign(memoryCache, store);
  }
}

// Get trade mode for a user
export function getTradeMode(userId: string): 'auto' | 'win' | 'lose' {
  // Check memory cache first (fastest, always available)
  if (memoryCache[userId]) {
    const mode = memoryCache[userId];
    console.log('[v0] getTradeMode: Found', userId, 'in memory cache:', mode);
    return mode;
  }
  
  // Try file second (persistent across requests)
  try {
    const store = readTradeControlStore();
    if (store[userId]) {
      const mode = store[userId];
      console.log('[v0] getTradeMode: Found', userId, 'in file:', mode);
      return mode;
    }
  } catch (error) {
    console.error('[v0] getTradeMode: Error reading file:', error);
  }
  
  // Default to auto
  console.log('[v0] getTradeMode: No mode found for', userId, ', returning auto');
  return 'auto';
}

// Set trade mode for a user
export function setTradeMode(userId: string, mode: 'auto' | 'win' | 'lose') {
  // Always update memory cache immediately
  memoryCache[userId] = mode;
  console.log('[v0] Set trade mode in memory cache for user', userId, 'to', mode);
  
  // Try to persist to file
  try {
    const store = readTradeControlStore();
    store[userId] = mode;
    writeTradeControlStore(store);
    console.log('[v0] Set trade mode persisted to file for user', userId, 'to', mode);
  } catch (error) {
    console.error('[v0] Error persisting trade mode to file:', error);
    console.log('[v0] Mode saved in memory cache, will persist on next successful write');
  }
}

// Get all trade modes
export function getAllTradeModes(): TradeControlStore {
  try {
    const fileStore = readTradeControlStore();
    // Merge with memory cache to ensure we have all data
    return { ...memoryCache, ...fileStore };
  } catch (error) {
    console.error('[v0] getAllTradeModes: Error, returning memory cache');
    return memoryCache;
  }
}

// Clear all trade modes
export function clearAllTradeModes() {
  memoryCache = {};
  try {
    writeTradeControlStore({});
    console.log('[v0] Cleared all trade modes from file');
  } catch (error) {
    console.error('[v0] Error clearing trade modes:', error);
  }
}

// Initialize on module load - ensures cache is populated from file
initializeStore();
