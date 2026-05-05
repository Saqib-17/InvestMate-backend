import IORedis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

const isRedisEnabled = process.env.REDIS_ENABLED === 'true';

const redisConfig = {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: null,
};

let redisConnection = null;

if (isRedisEnabled) {
    redisConnection = new IORedis(redisConfig);

    redisConnection.on('connect', () => {
        console.log('Redis connected successfully');
    });

    redisConnection.on('error', (err) => {
        console.error('Redis connection error:', err);
    });
} else {
    console.log('Redis is disabled');
}

export { redisConnection };
export default redisConfig;
