import { redisConnection } from '../config/redis.js';

const CACHE_TTL = 3600; // Default 1 hour

export const setCache = async (key, data, ttl = CACHE_TTL) => {
    try {
        await redisConnection.set(key, JSON.stringify(data), 'EX', ttl);
    } catch (err) {
        console.error(`[Cache] Set Error: ${err.message}`);
    }
};

export const getCache = async (key) => {
    try {
        const cached = await redisConnection.get(key);
        return cached ? JSON.parse(cached) : null;
    } catch (err) {
        console.error(`[Cache] Get Error: ${err.message}`);
        return null;
    }
};

export const delCache = async (key) => {
    try {
        await redisConnection.del(key);
    } catch (err) {
        console.error(`[Cache] Delete Error: ${err.message}`);
    }
};

export const invalidateDashboardCache = async (userId = null) => {
    try {
        // Invalidate admin dashboard
        await redisConnection.del('dashboard:admin');

        // If userId provided, invalidate their specific dashboard
        if (userId) {
            await redisConnection.del(`dashboard:user:${userId}`);
        }
    } catch (err) {
        console.error(`[Cache] Invalidation Error: ${err.message}`);
    }
};
