import User from '../models/User.js';
import Payment from '../models/Payment.js';
import analyticsHelper from '../helpers/analyticsHelper.js';
import withTransaction from '../helpers/transactionHelper.js';
import { getCache, setCache } from '../helpers/cacheHelper.js';

/**
 * User Controller
 *
 * Handles:
 * - User Profile Management (Read, Update, Delete)
 * - User Dashboard Analytics
 *
 * Mutations are wrapped in transactions for data integrity.
 */

const toFixedNumber = (num) => Number(Number(num || 0).toFixed(2));

// Get all users (Admin only)
export const getAllUsersController = async (req, res) => {
    try {
        const users = await User.find({}).select('-password').sort({ createdAt: -1 });
        res.status(200).send({
            success: true,
            message: 'All users list fetched',
            count: users.length,
            users,
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in getting all users',
            error: error.message,
        });
    }
};

// Get single user by ID
export const getUserByIdController = async (req, res) => {
    try {
        const { id } = req.params;

        // Ownership check: user can only see their own profile, admin can see any
        if (req.user._id !== id && req.user._id !== 'static-admin-id') {
            const requester = await User.findById(req.user._id);
            if (!requester || requester.role !== 'admin') {
                return res.status(401).send({
                    success: false,
                    message: 'Unauthorized access to this profile',
                });
            }
        }

        const user = await User.findById(id).select('-password');
        if (!user) {
            return res.status(404).send({
                success: false,
                message: 'User not found',
            });
        }

        res.status(200).send({
            success: true,
            message: 'User details fetched',
            user,
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in getting user',
            error: error.message,
        });
    }
};

// Update user
export const updateUserController = async (req, res) => {
    try {
        const { id } = req.params;

        // Ownership check
        if (req.user._id !== id && req.user._id !== 'static-admin-id') {
            const requester = await User.findById(req.user._id);
            if (!requester || requester.role !== 'admin') {
                return res.status(401).send({
                    success: false,
                    message: 'Unauthorized access to update this profile',
                });
            }
        }

        await withTransaction(async (session) => {
            const { fullName, phone, address, featured, featuredInfo } = req.body || {};
            const profileImage = req.file ? req.file.path : undefined;

            const user = await User.findById(id).session(session);
            if (!user) throw new Error('User not found');

            if (fullName) user.fullName = fullName;
            if (phone) user.phone = phone;
            if (address) user.address = address;
            if (featured !== undefined) user.featured = featured;
            if (featuredInfo) user.featuredInfo = featuredInfo;
            if (profileImage) user.profileImage = profileImage;

            await user.save({ session });
        });

        // Fetch updated user to return
        const updatedUser = await User.findById(id).select('-password');

        res.status(200).send({
            success: true,
            message: 'User updated successfully',
            user: updatedUser,
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in updating user',
            error: error.message,
        });
    }
};

// Delete user
export const deleteUserController = async (req, res) => {
    try {
        const { id } = req.params;

        // Ownership check
        if (req.user._id !== id && req.user._id !== 'static-admin-id') {
            const requester = await User.findById(req.user._id);
            if (!requester || requester.role !== 'admin') {
                return res.status(401).send({
                    success: false,
                    message: 'Unauthorized access to delete this profile',
                });
            }
        }

        await withTransaction(async (session) => {
            const user = await User.findById(id).session(session);
            if (!user) throw new Error('User not found');

            await User.findByIdAndDelete(id).session(session);
        });

        res.status(200).send({
            success: true,
            message: 'User deleted successfully',
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in deleting user',
            error: error.message,
        });
    }
};

// Advanced User Dashboard
export const getUserDashboardController = async (req, res) => {
    try {
        const userID = req.user._id;
        const cacheKey = `dashboard:user:${userID}`;

        const cachedData = await getCache(cacheKey);
        if (cachedData) {
            return res.status(200).send({
                success: true,
                dashboard: cachedData,
                fromCache: true
            });
        }

        const user = await User.findById(userID);
        if (!user) {
            return res.status(404).send({ success: false, message: 'User not found' });
        }

        const payments = await Payment.find({ userID: userID, status: { $ne: 'cancelled' } }).populate('projectID');

        const dashboardData = {
            totalInvested: toFixedNumber(user.totalInvestment),
            totalReturned: toFixedNumber(user.totalReturned),
            activeInvestments: 0,
            closedInvestments: 0,
            combinedROI: 0,
            projectedTotalReturns: 0,
            typeBreakdown: {
                Revenue: 0,
                'Profit Share': 0,
            },
            investmentHistory: []
        };

        // ROI based on actuals so far
        dashboardData.combinedROI = analyticsHelper.calculateROI(dashboardData.totalReturned, dashboardData.totalInvested);

        payments.forEach(payment => {
            const project = payment.projectID;
            if (!project) return;

            const isClosed = project.status === 'closed' || payment.status === 'completed';
            if (isClosed) {
                dashboardData.closedInvestments++;
            } else {
                dashboardData.activeInvestments++;
            }

            if (payment.rewardTier) {
                if (dashboardData.typeBreakdown[payment.rewardTier] === undefined) {
                    dashboardData.typeBreakdown[payment.rewardTier] = 0;
                }
                dashboardData.typeBreakdown[payment.rewardTier] += payment.investedAmount;
            }

            const projectedReturn = analyticsHelper.calculateProjectedReturn(
                payment.investedAmount,
                project.annualReturn,
                project.investmentDurationMonths
            );
            dashboardData.projectedTotalReturns += projectedReturn;

            dashboardData.investmentHistory.push({
                paymentID: payment._id,
                projectID: project._id,
                projectName: project.title,
                investedAmount: toFixedNumber(payment.investedAmount),
                totalReturned: toFixedNumber(payment.totalReturned),
                remaining: toFixedNumber(payment.remainingReturnableAmount),
                rewardTier: payment.rewardTier,
                status: payment.status,
                projectStatus: project.status,
                durationMonths: project.investmentDurationMonths,
                runningTimeMonths: analyticsHelper.calculateRunningDuration(payment.createdAt),
                roi: analyticsHelper.calculateROI(payment.totalReturned, payment.investedAmount),
                projectedReturn: toFixedNumber(projectedReturn),
                date: payment.createdAt
            });
        });

        dashboardData.projectedTotalReturns = toFixedNumber(dashboardData.projectedTotalReturns);

        await setCache(cacheKey, dashboardData, 1800); // 30 mins TTL

        res.status(200).send({
            success: true,
            dashboard: dashboardData
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in fetching user dashboard',
            error: error.message
        });
    }
};
