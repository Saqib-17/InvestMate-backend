import { Queue, Worker } from 'bullmq';
import { redisConnection } from '../config/redis.js';
import { sendEmail } from '../services/emailService.js';

/**
 * Notification Queue
 * Handles background email sending to prevent blocking main threads.
 */

let notificationQueueInstance = null;
let notificationWorkerInstance = null;

if (redisConnection) {
    notificationQueueInstance = new Queue('notifications', {
        connection: redisConnection
    });

    notificationWorkerInstance = new Worker('notifications', async (job) => {
        const { to, subject, text, html } = job.data;
        console.log(`[Notification Worker] Sending email to: ${to}`);
        try {
            await sendEmail(to, subject, text, html);
        } catch (error) {
            console.error(`[Notification Worker] Job ${job.id} failed: ${error.message}`);
            throw error;
        }
    }, {
        connection: redisConnection,
        limiter: {
            max: 10,
            duration: 1000
        }
    });

    notificationWorkerInstance.on('completed', (job) => {
        console.log(`[Notification Worker] Job ${job.id} completed.`);
    });

    notificationWorkerInstance.on('failed', (job, err) => {
        console.error(`[Notification Worker] Job ${job.id} failed: ${err.message}`);
    });
}

/**
 * Proxy object to handle queueing vs direct execution
 */
export const notificationQueue = {
    add: async (name, data) => {
        if (notificationQueueInstance) {
            return await notificationQueueInstance.add(name, data);
        } else {
            console.log(`[Notification] Redis disabled. Sending email directly to: ${data.to}`);
            return await sendEmail(data.to, data.subject, data.text, data.html);
        }
    }
};

export { notificationWorkerInstance as notificationWorker };
