import Project from '../models/Project.js';
import User from '../models/User.js';
import Payment from '../models/Payment.js';
import ReturnBatch from '../models/ReturnBatch.js';
import mongoose from 'mongoose';
import { invalidateDashboardCache } from '../helpers/cacheHelper.js';
import { notificationQueue } from '../queues/notificationQueue.js';
import { templates } from './emailService.js';

const toFixedNumber = (num) => Number(Number(num || 0).toFixed(2));

/**
 * Finalize bulk return distribution
 * Triggered after admin payment for distribution is confirmed.
 */
export const finalizeReturnDistribution = async (paymentID, session) => {
    let query = Payment.findById(paymentID);
    if (session) query = query.session(session);
    const mainPayment = await query;
    if (!mainPayment) throw new Error('Return payment record not found');
    if (mainPayment.status === 'confirmed' || mainPayment.status === 'completed') {
        return mainPayment; // Idempotency
    }

    const { metadata, investedAmount: totalPoolAmount } = mainPayment;
    if (!metadata || !metadata.distributions) {
        throw new Error('Distribution metadata missing in payment record');
    }

    const { projectId, rewardTier, distributionMode, distributions, categoryAmount, adminID, isClosure } = metadata;

    let projectQuery = Project.findById(projectId);
    if (session) projectQuery = projectQuery.session(session);
    const project = await projectQuery;
    if (!project) throw new Error('Project not found');

    let distributedTotal = 0;
    const finalDistributions = [];

    // Execute the distribution for each user based on stored metadata
    for (const dist of distributions) {
        let payQuery = Payment.findById(dist.paymentID);
        if (session) payQuery = payQuery.session(session);
        const payment = await payQuery;
        if (!payment) continue;

        const share = dist.returnAmount;
        const previousReturned = toFixedNumber(payment.totalReturned);
        const newTotalReturned = toFixedNumber(previousReturned + share);
        const newRemaining = toFixedNumber(payment.remainingReturnableAmount - share);

        await Payment.findByIdAndUpdate(payment._id, {
            totalReturned: newTotalReturned,
            remainingReturnableAmount: newRemaining,
            status: newRemaining <= 0 ? 'completed' : payment.status
        }, { session });

        // Update User wallet and history
        const user = await User.findByIdAndUpdate(payment.userID, {
            $inc: {
                walletBalance: share,
                totalReturned: share
            }
        }, { session });

        // Trigger Notification
        if (user && user.email) {
            const emailData = templates.returnReceived(user.fullName, share, project.title);
            await notificationQueue.add(`return-${payment._id}-${paymentID}`, {
                to: user.email,
                ...emailData
            });
        }

        // If this is a closure, update the individual user's project status
        if (isClosure) {
            await User.updateOne(
                { _id: payment.userID, "projects.projectID": projectId },
                {
                    $set: {
                        "projects.$.status": false,
                        "projects.$.isClosed": true,
                        "projects.$.closedAt": new Date()
                    }
                },
                { session }
            );
        }

        distributedTotal += share;
        finalDistributions.push({
            ...dist,
            previousReturned: previousReturned,
            totalReturnedAfterThis: newTotalReturned,
            status: 'processed'
        });
    }

    // Update Project Stats
    project.totalReturnDistributed = toFixedNumber((project.totalReturnDistributed || 0) + distributedTotal);

    // Finalize Project Closure if flag is set
    if (isClosure) {
        project.status = 'closed';
        project.closedAt = new Date();

        // Also ensure ANY other users who weren't in this specific tier/pool are marked as closed
        await User.updateMany(
            { "projects.projectID": projectId },
            {
                $set: {
                    "projects.$.status": false,
                    "projects.$.isClosed": true,
                    "projects.$.closedAt": new Date()
                }
            },
            { session }
        );
    }

    await project.save({ session });

    // Create Audit Record (ReturnBatch)
    await ReturnBatch.create(
        [{
            projectID: projectId,
            categoryAmount: Number(categoryAmount),
            amountPerUser: distributionMode === 'flat' ? Number(categoryAmount) : (distributedTotal / (distributions.length || 1)),
            totalDistributedAmount: toFixedNumber(distributedTotal),
            distributionMode,
            rewardTier: rewardTier || 'Revenue',
            totalUsers: finalDistributions.length,
            distributions: finalDistributions,
            approvedBy: mongoose.Types.ObjectId.isValid(adminID) ? adminID : null,
            status: 'completed',
            approvalNote: isClosure ? 'Final distribution upon project closure' : 'Regular return distribution'
        }],
        { session }
    );

    // Update main distribution payment status
    await Payment.findByIdAndUpdate(paymentID, { status: 'confirmed' }, { session });

    // Invalidate Caches
    await invalidateDashboardCache(); // Admin
    for (const dist of distributions) {
        await invalidateDashboardCache(dist.userID);
    }

    return { success: true, distributedTotal, isClosure };
};
