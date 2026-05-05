import Project from '../models/Project.js';
import User from '../models/User.js';
import Payment from '../models/Payment.js';
import mongoose from 'mongoose';
import { invalidateDashboardCache } from '../helpers/cacheHelper.js';
import { notificationQueue } from '../queues/notificationQueue.js';
import { templates } from './emailService.js';

const toFixedNumber = (num) => Number(Number(num || 0).toFixed(2));

/**
 * Finalize Investment Logic
 * This is executed atomically after gateway confirmation.
 */
export const finalizeInvestment = async (paymentID, session) => {
    let query = Payment.findById(paymentID);
    if (session) query = query.session(session);
    const payment = await query;
    if (!payment) throw new Error('Payment record not found');

    if (payment.status === 'confirmed' || payment.status === 'completed') {
        return payment;
    }

    const { projectID, userID, investedAmount } = payment;

    const options = session ? { session, new: true } : { new: true };

    // 1. Update Project document
    const project = await Project.findByIdAndUpdate(projectID, {
        $push: { invested: { userID, investedAmount: toFixedNumber(investedAmount) } },
        $inc: { raised: toFixedNumber(investedAmount), totalInvestors: 1 }
    }, options);

    if (!project) throw new Error('Project not found');

    // 2. Update User document
    const user = await User.findByIdAndUpdate(userID, {
        $push: {
            projects: {
                projectID: project._id,
                amount: toFixedNumber(investedAmount),
                status: true
            }
        },
        $inc: { totalInvestment: toFixedNumber(investedAmount) }
    }, options);

    if (!user) throw new Error('User not found');

    // 3. Update Payment record
    await Payment.findByIdAndUpdate(payment._id, { status: 'confirmed' }, { session });

    // 4. Invalidate Caches
    await invalidateDashboardCache(userID);

    // 5. Trigger Notification
    const emailData = templates.investmentSuccess(user.fullName, toFixedNumber(investedAmount), project.title);
    await notificationQueue.add(`invest-${payment._id}`, {
        to: user.email,
        ...emailData
    });

    return { project, userInvestment: { totalInvestment: user.totalInvestment, projectCount: user.projects.length } };
};
