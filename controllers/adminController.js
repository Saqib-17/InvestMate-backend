import cloudinary from '../config/cloudinary.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Project from '../models/Project.js';
import Payment from '../models/Payment.js';
import ReturnBatch from '../models/ReturnBatch.js';
import { finalizeReturnDistribution } from '../services/distributionService.js';
import { getCache, setCache } from '../helpers/cacheHelper.js';
import { initiateSSLCommerzPayment } from '../helpers/sslCommerzHelper.js';
import { withTransaction } from '../helpers/transactionHelper.js';

/**
 * Admin Controller
 *
 * Handles:
 * - Cloudinary resource monitoring and cleanup
 * - Secure return distribution (flat & proportional)
 * - Project-level analytics dashboard
 * - Platform-wide admin dashboard metrics
 * - Return batch tracking & audit logging
 * - Atomic bulk project closure with synchronized updates
 *
 * All financial mutations are executed within transactions
 * to ensure consistency and prevent partial updates.
 */

const toFixedNumber = (num) => Number(Number(num || 0).toFixed(2));

const validatePositiveAmount = (amount) => {
    if (!amount || isNaN(amount) || Number(amount) <= 0) {
        throw new Error('Invalid amount provided');
    }
};

export const getCloudinaryStats = async (req, res) => {
    try {
        const usage = await cloudinary.api.usage();
        // Include context: true to see projectId for orphan detection
        const resources = await cloudinary.api.resources({
            max_results: 500,
            context: true
        });

        if (!resources || !resources.resources) {
            throw new Error('Failed to fetch resources from Cloudinary');
        }

        const orphanResources = resources.resources.filter(
            (resource) => !resource.context?.projectId
        );

        // usage.storage.used and usage.bandwidth.used are correct based on Cloudinary API
        // but let's ensure we handle potential missing fields gracefully
        const storageUsed = usage?.storage?.used || 0;
        const bandwidthUsed = usage?.bandwidth?.used || 0;

        res.status(200).send({
            success: true,
            data: {
                storage_usage: `${(storageUsed / (1024 * 1024)).toFixed(2)} MB`,
                bandwidth_usage: `${(bandwidthUsed / (1024 * 1024)).toFixed(2)} MB`,
                total_resources: resources.resources.length,
                orphan_resources: orphanResources.length,
            },
        });
    } catch (error) {
        console.error('[AdminAPI] Cloudinary Stats Error:', error);
        res.status(500).send({
            success: false,
            message: `Cloudinary API failure: ${error.message}`,
        });
    }
};

export const getDetailedCloudinaryStats = async (req, res) => {
    try {
        const query = req.query || {};
        const body = req.body || {};

        const rawMaxResults = query.max_results || body.max_results || 500;
        const maxResults = parseInt(rawMaxResults);
        const checkOrphans = (query.check_orphans === 'true' || body.check_orphans === true);

        const resources = await cloudinary.api.resources({
            max_results: isNaN(maxResults) ? 500 : Math.min(maxResults, 500),
            context: true,
            tags: true,
        });

        if (!resources || !resources.resources) {
            throw new Error('Invalid response from Cloudinary');
        }

        let orphans = [];
        if (checkOrphans) {
            orphans = resources.resources.filter(r => !r.context || !r.context.projectId);
        }

        res.status(200).send({
            success: true,
            data: {
                total_count: resources.resources.length,
                orphans_count: orphans.length,
                resources: resources.resources.map(r => ({
                    public_id: r.public_id,
                    format: r.format,
                    bytes: r.bytes,
                    created_at: r.created_at,
                    context: r.context
                })),
                orphans: orphans.map(r => r.public_id)
            }
        });
    } catch (error) {
        console.error('[AdminAPI] Detailed Cloudinary Stats Error:', error);
        res.status(500).send({
            success: false,
            message: `Cloudinary Detailed Stats Failed: ${error.message}`
        });
    }
};

export const deleteCloudinaryAsset = async (req, res) => {
    try {
        const { public_id } = req.params;
        if (!public_id) {
            return res.status(400).send({ success: false, message: 'Public ID required' });
        }

        const result = await cloudinary.uploader.destroy(public_id);

        res.status(200).send({
            success: true,
            message: 'Asset deleted successfully',
            data: result
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: `Delete Failed: ${error.message}`
        });
    }
};

export const distributeReturn = async (req, res) => {
    try {
        // Accept both frontend (projectID, totalAmount) and backend (projectId, amount) naming conventions
        const requestData = req.body || {};

        // Normalize field names - prioritize frontend naming
        const projectId = requestData.projectID || requestData.projectId;
        const amount = requestData.totalAmount || requestData.amount;
        const { mode, minInvestedAmount, maxInvestedAmount, status, rewardTier } = requestData;

        if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
            return res.status(400).send({ success: false, message: 'Invalid or missing Project ID' });
        }

        const adminID = req.user._id === 'static-admin-id' ? '000000000000000000000000' : req.user._id;

        validatePositiveAmount(amount);

        if (!projectId || !status || !rewardTier) {
            return res.status(400).send({ success: false, message: 'Missing required fields (projectId/projectID, totalAmount/amount, status, rewardTier)' });
        }

        let tran_id = `TXN-RET-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        let calculatedTotal = 0;
        let finalDistributions = [];
        let projectTitle = '';

        // 1. Prepare data within transaction
        await withTransaction(async (session) => {
            const project = await Project.findById(projectId).session(session);
            if (!project) throw new Error('Project not found');
            if (project.status === 'closed') throw new Error('Project is closed. Cannot distribute returns.');
            projectTitle = project.title;

            const query = {
                projectID: projectId,
                rewardTier: rewardTier,
                status: 'confirmed',
                remainingReturnableAmount: { $gt: 0 }
            };

            if (minInvestedAmount !== undefined || maxInvestedAmount !== undefined) {
                query.investedAmount = {};
                if (minInvestedAmount !== undefined) query.investedAmount.$gte = Number(minInvestedAmount);
                if (maxInvestedAmount !== undefined) query.investedAmount.$lte = Number(maxInvestedAmount);
            }

            const payments = await Payment.find(query).session(session);
            if (!payments.length) throw new Error('No eligible investments found for this criteria');

            const totalInvestedInPool = payments.reduce((sum, p) => sum + p.investedAmount, 0);
            const distributionMode = (minInvestedAmount || maxInvestedAmount) ? 'flat' : (mode || 'proportional');

            if (distributionMode === 'proportional' && totalInvestedInPool === 0) {
                throw new Error('Total investment in pool is 0, cannot distribute proportionally');
            }

            for (const payment of payments) {
                let share = (distributionMode === 'flat')
                    ? Number(amount)
                    : (payment.investedAmount / totalInvestedInPool) * Number(amount);

                share = toFixedNumber(share);
                if (share > payment.remainingReturnableAmount) {
                    throw new Error(`User ${payment.userID} would receive ${share}, but only ${payment.remainingReturnableAmount} is remaining.`);
                }
                if (share <= 0) continue;

                calculatedTotal += share;
                finalDistributions.push({
                    userID: payment.userID,
                    paymentID: payment._id,
                    investedAmount: payment.investedAmount,
                    returnAmount: share,
                });
            }

            // Create Pending Return Payment Record
            const returnPayment = new Payment({
                userID: adminID,
                projectID: project._id,
                projectName: project.title,
                investedAmount: toFixedNumber(calculatedTotal),
                paymentMethod: 'MobileBanking',
                mobileBankingType: 'bkash',
                rewardTier: rewardTier,
                remainingReturnableAmount: 0,
                transactionID: tran_id,
                userDetails: {
                    fullName: 'Admin Distributor',
                    email: 'admin@investmate.com',
                    phone: '0000000000'
                },
                status: 'pending',
                paymentType: 'Return',
                metadata: {
                    projectId,
                    rewardTier,
                    distributionMode,
                    distributions: finalDistributions,
                    categoryAmount: amount,
                    adminID
                }
            });
            await returnPayment.save({ session });
        });

        // 2. Initiate SSLCommerz Payment (OUTSIDE transaction)
        const host = process.env.API_URL || `${req.protocol}://${req.get('host')}`;
        // Normalize host to remove /api if present at the end for webhook construction
        const baseHost = host.replace(/\/api$/, '');

        const sslData = {
            amount: toFixedNumber(calculatedTotal),
            tran_id: tran_id,
            success_url: `${baseHost}/api/webhooks/payment/success?tran_id=${tran_id}`,
            fail_url: `${baseHost}/api/webhooks/payment/fail?tran_id=${tran_id}`,
            cancel_url: `${baseHost}/api/webhooks/payment/cancel?tran_id=${tran_id}`,
            ipn_url: `${baseHost}/api/webhooks/payment/ipn`,
            cus_name: 'Admin Distributor',
            cus_email: 'admin@investmate.com',
            cus_phone: '0000000000',
            product_name: `Returns: ${projectTitle}`
        };

        const sslResponse = await initiateSSLCommerzPayment(sslData);
        console.log(`[SSLCommerz] Gateway URL generated: ${sslResponse.GatewayPageURL}`);

        // 3. Update Record with Session ID
        await Payment.findOneAndUpdate(
            { transactionID: tran_id },
            { sslSessionId: sslResponse.sessionkey }
        );

        res.status(200).send({
            success: true,
            message: 'Returns distribution sequence initiated',
            url: sslResponse.GatewayPageURL,
            transactionID: tran_id,
            totalDistributed: calculatedTotal
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: `Distribution failed: ${error.message}`
        });
    }
};

export const getProjectDashboard = async (req, res) => {
    try {
        const { projectId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(projectId)) {
            return res.status(400).send({ success: false, message: 'Invalid Project ID format' });
        }

        const project = await Project.findById(projectId);
        if (!project) return res.status(404).send({ success: false, message: 'Project not found' });

        const totalInvestment = project.raised;
        const totalReturns = project.totalReturnDistributed;
        const investorCount = project.invested.length;

        // Fetch detailed stats like old controller did?
        // The old controller had elaborate stats: paymentStats aggregate, list of investors etc.
        // We must PRESERVE full functionality.

        const paymentStats = await Payment.aggregate([
            { $match: { projectID: new mongoose.Types.ObjectId(projectId), status: { $ne: 'cancelled' } } },
            {
                $group: {
                    _id: '$rewardTier',
                    totalInvested: { $sum: '$investedAmount' },
                    totalReturned: { $sum: '$totalReturned' },
                    investorCount: { $sum: 1 },
                    confirmedCount: {
                        $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] }
                    },
                    completedCount: {
                        $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
                    }
                }
            }
        ]);

        const investors = await Payment.find({ projectID: projectId })
            .select('userID userDetails investedAmount rewardTier status totalReturned remainingReturnableAmount transactionID paymentMethod mobileBankingType createdAt')
            .sort({ createdAt: -1 });

        const totalPaymentsDone = investors.length;
        const totalRemaining = investors.reduce((sum, p) => sum + p.remainingReturnableAmount, 0);

        res.status(200).send({
            success: true,
            project: {
                title: project.title,
                goal: project.goal,
                raised: toFixedNumber(project.raised),
                investmentDurationMonths: project.investmentDurationMonths,
                annualReturn: project.annualReturn,
                riskGrade: project.riskGrade,
                projectType: project.projectType,
                businessType: project.businessType,
                industry: project.industry,
                establishedIn: project.establishedIn,
                status: project.status,
                averageRating: project.averageRating,
                totalReturnDistributed: toFixedNumber(project.totalReturnDistributed || 0)
            },
            stats: {
                tiers: paymentStats,
                summary: {
                    totalPayments: totalPaymentsDone,
                    totalReturnDistributed: toFixedNumber(project.totalReturnDistributed),
                    pendingInfo: toFixedNumber(totalRemaining)
                }
            },
            investors
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: `Project Dashboard Error: ${error.message}`
        });
    }
};

export const getProjectPayments = async (req, res) => {
    try {
        const { projectId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(projectId)) {
            return res.status(400).send({ success: false, message: 'Invalid Project ID format' });
        }

        const payments = await Payment.find({ projectID: projectId }).sort({ createdAt: -1 });

        res.status(200).send({
            success: true,
            count: payments.length,
            payments
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: `Error fetching payments: ${error.message}`
        });
    }
};

export const getProjectReturnBatches = async (req, res) => {
    try {
        const { projectId } = req.params;

        if (projectId !== 'all' && !mongoose.Types.ObjectId.isValid(projectId)) {
            return res.status(400).send({ success: false, message: 'Invalid Project ID format' });
        }

        const query = projectId === 'all' ? {} : { projectID: projectId };
        const batches = await ReturnBatch.find(query)
            .sort({ createdAt: -1 })
            .populate('approvedBy', 'fullName email');

        res.status(200).send({
            success: true,
            count: batches.length,
            batches
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: `Error fetching batches: ${error.message}`
        });
    }
};

export const getAdminDashboard = async (req, res) => {
    try {
        const cacheKey = 'dashboard:admin';
        const cachedData = await getCache(cacheKey);
        if (cachedData) {
            return res.status(200).send({
                success: true,
                dashboard: cachedData,
                fromCache: true
            });
        }

        const totalUsers = await User.countDocuments({ isDeleted: false });
        const activeProjects = await Project.countDocuments({ status: { $in: ['active', 'funded'] } });
        const closedProjects = await Project.countDocuments({ status: 'closed' });
        const totalProjects = await Project.countDocuments();

        const platformStats = await Payment.aggregate([
            { $match: { status: { $ne: 'cancelled' } } },
            {
                $group: {
                    _id: null,
                    totalInvested: { $sum: '$investedAmount' },
                    totalReturned: { $sum: '$totalReturned' },
                    investorCount: { $addToSet: '$userID' }
                }
            }
        ]);

        const typeBreakdown = await Payment.aggregate([
            { $match: { status: { $ne: 'cancelled' } } },
            {
                $group: {
                    _id: '$rewardTier',
                    invested: { $sum: '$investedAmount' }
                }
            }
        ]);

        const stats = platformStats[0] || { totalInvested: 0, totalReturned: 0, investorCount: [] };
        const dashboardData = {
            totalUsers,
            totalProjects,
            totalActiveProjects: activeProjects,
            totalClosedProjects: closedProjects,
            totalInvestedCapital: toFixedNumber(stats.totalInvested),
            totalReturnsDistributed: toFixedNumber(stats.totalReturned),
            activeInvestorCount: stats.investorCount.length,
            distributionByType: typeBreakdown,
        };

        await setCache(cacheKey, dashboardData, 3600);

        res.status(200).send({
            success: true,
            dashboard: dashboardData
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: `Admin Dashboard Error: ${error.message}`
        });
    }
};

export const bulkProjectClosure = async (req, res) => {
    try {
        const { projectId, distributeFinal, finalAmount, returnType, rewardTier } = req.body || {};

        if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
            return res.status(400).send({ success: false, message: 'Invalid or missing Project ID' });
        }

        const adminID = req.user._id === 'static-admin-id' ? '000000000000000000000000' : req.user._id;

        if (!projectId) return res.status(400).send({ success: false, message: 'Project ID is required' });

        const closureResult = await withTransaction(async (session) => {
            const project = await Project.findById(projectId).session(session);
            if (!project) throw new Error('Project not found');
            if (project.status === 'closed') throw new Error('Project already closed');

            // 1. Optional Distribute Final Returns (Gateway Flow)
            if (distributeFinal) {
                if (!finalAmount || !returnType || !rewardTier) {
                    throw new Error('Missing distribution details (finalAmount, returnType, rewardTier)');
                }
                validatePositiveAmount(finalAmount);

                const payments = await Payment.find({
                    projectID: projectId,
                    rewardTier: rewardTier,
                    status: 'confirmed',
                    remainingReturnableAmount: { $gt: 0 }
                }).session(session);

                if (payments.length > 0) {
                    const totalInvestedInPool = payments.reduce((sum, p) => sum + p.investedAmount, 0);
                    let actualDistributed = 0;
                    const distributions = [];

                    for (const payment of payments) {
                        let share = (payment.investedAmount / totalInvestedInPool) * Number(finalAmount);
                        share = toFixedNumber(share);

                        if (share > payment.remainingReturnableAmount) {
                            share = payment.remainingReturnableAmount;
                        }

                        if (share <= 0) continue;

                        distributions.push({
                            userID: payment.userID,
                            paymentID: payment._id,
                            investedAmount: payment.investedAmount,
                            returnAmount: share,
                        });

                        actualDistributed += share;
                    }

                    const tran_id = `TXN-CLOSE-RET-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

                    const returnPayment = new Payment({
                        userID: adminID,
                        projectID: project._id,
                        projectName: project.title,
                        investedAmount: toFixedNumber(actualDistributed),
                        paymentMethod: 'MobileBanking',
                        mobileBankingType: 'bkash',
                        rewardTier: rewardTier,
                        remainingReturnableAmount: 0,
                        transactionID: tran_id,
                        userDetails: {
                            fullName: 'Admin Distributor',
                            email: 'admin@investmate.com',
                            phone: '0000000000'
                        },
                        status: 'pending',
                        paymentType: 'Return',
                        metadata: {
                            projectId,
                            rewardTier,
                            distributionMode: 'proportional',
                            distributions,
                            categoryAmount: finalAmount,
                            adminID,
                            isClosure: true // CRITICAL FLAG
                        }
                    });
                    await returnPayment.save({ session });

                    const host = process.env.API_URL || `${req.protocol}://${req.get('host')}`;
                    const sslData = {
                        amount: toFixedNumber(actualDistributed),
                        tran_id: tran_id,
                        success_url: `${host}/api/webhooks/payment/success?tran_id=${tran_id}`,
                        fail_url: `${host}/api/webhooks/payment/fail?tran_id=${tran_id}`,
                        cancel_url: `${host}/api/webhooks/payment/cancel?tran_id=${tran_id}`,
                        ipn_url: `${host}/api/webhooks/payment/ipn`,
                        cus_name: 'Admin Distributor',
                        cus_email: 'admin@investmate.com',
                        cus_phone: '0000000000',
                        product_name: `Closure: ${project.title}`
                    };

                    const sslResponse = await initiateSSLCommerzPayment(sslData);
                    returnPayment.sslSessionId = sslResponse.sessionkey;
                    await returnPayment.save({ session });

                    return {
                        url: sslResponse.GatewayPageURL,
                        transactionID: tran_id,
                        isClosureRequested: true,
                        totalDistributed: actualDistributed
                    };
                }
            }

            // 2. Direct Close if no distribution requested
            project.status = 'closed';
            project.closedAt = new Date();
            await project.save({ session });

            await User.updateMany(
                { "projects.projectID": projectId },
                { $set: { "projects.$.status": false, "projects.$.isClosed": true, "projects.$.closedAt": new Date() } },
                { session }
            );

            return { success: true, isClosureRequested: false };
        });

        res.status(200).send({
            success: true,
            message: closureResult.isClosureRequested
                ? 'Closure distribution initiated'
                : 'Project closed successfully',
            ...closureResult
        });

    } catch (error) {
        res.status(500).send({
            success: false,
            message: error.message || 'Error in bulk project closure'
        });
    }
};

export const getOrphanedSessions = async (req, res) => {
    try {
        const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);

        const orphaned = await Payment.find({
            status: 'pending',
            createdAt: { $lt: thirtyMinutesAgo }
        }).populate('userID', 'fullName email').sort({ createdAt: -1 });

        res.status(200).send({
            success: true,
            count: orphaned.length,
            orphaned
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: `Error fetching orphaned sessions: ${error.message}`
        });
    }
};
