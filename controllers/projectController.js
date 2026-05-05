import cloudinary from '../config/cloudinary.js';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Project from '../models/Project.js';
import Payment from '../models/Payment.js';
import ReturnBatch from '../models/ReturnBatch.js';
import withTransaction from '../helpers/transactionHelper.js';
import fs from 'fs';
import { initiateSSLCommerzPayment } from '../helpers/sslCommerzHelper.js';

/**
 * Project Controller
 *
 * Handles:
 * - Project Creation, Updates, Deletion
 * - Investment Processing (Atomic)
 * - Ratings & Comments
 * - Public Project Retrieval
 *
 * All financial mutations are executed within transactions
 * to ensure consistency and prevent partial updates.
 */

const toFixedNumber = (num) => Number(Number(num || 0).toFixed(2));

// Create a new project
export const createProject = async (req, res) => {
    try {
        await withTransaction(async (session) => {
            const {
                title,
                description,
                goal,
                minimumInvestment,
                businessType,
                industry,
                projectType,
                establishedIn,
                investmentDurationMonths,
                annualReturn,
                riskGrade,
                titleVideoLink,
                rewardTier,
            } = req.body || {};

            if (!title || !description || !goal || !minimumInvestment || !projectType || !rewardTier) {
                throw new Error('Missing required fields (title, description, goal, minimumInvestment, projectType, rewardTier)');
            }

            let titleImage = '';
            let helperImages = [];

            if (req.files) {
                if (req.files['titleImage'] && req.files['titleImage'][0]) {
                    titleImage = req.files['titleImage'][0].path;
                }
                if (req.files['helperImages']) {
                    helperImages = req.files['helperImages'].map(file => file.path);
                }
            }

            const project = new Project({
                title,
                description,
                goal,
                minimumInvestment,
                businessType,
                industry,
                projectType,
                establishedIn,
                investmentDurationMonths,
                annualReturn,
                riskGrade,
                titleVideoLink,
                titleImage,
                helperImages,
                rewardTier,
            });

            await project.save({ session });

            return { project };
        });

        // Fetch created project to send back (outside transaction to avoid circular ref issue if any)
        // Actually fine to send the object created in memory.

        res.status(201).send({
            success: true,
            message: 'Project Created Successfully'
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in creating project',
            error: error.message,
        });
    }
};

// Get All Projects
export const getAllProjects = async (req, res) => {
    try {
        const projects = await Project.find({ isDeleted: false }).sort({ createdAt: -1 });
        res.status(200).send({
            success: true,
            count: projects.length,
            message: 'All Projects fetched successfully',
            projects,
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in getting projects',
            error: error.message,
        });
    }
};

// Get Single Project
export const getProjectById = async (req, res) => {
    try {
        const { id } = req.params;
        const project = await Project.findById(id).populate('comments.userID', 'fullName profileImage');
        if (!project) {
            return res.status(404).send({ success: false, message: 'Project not found' });
        }
        res.status(200).send({
            success: true,
            message: 'Single Project fetched',
            project,
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error while getting single project',
            error: error.message,
        });
    }
};

// Update Project
export const updateProject = async (req, res) => {
    try {
        const { id } = req.params;

        await withTransaction(async (session) => {
            const project = await Project.findById(id).session(session);
            if (!project) {
                throw new Error('Project not found');
            }

            const {
                title, description, goal, minimumInvestment, businessType,
                industry, projectType, establishedIn, investmentDurationMonths,
                annualReturn, riskGrade, titleVideoLink, rewardTier, status
            } = req.body || {};

            // Update fields
            if (title) project.title = title;
            if (description) project.description = description;
            if (goal) project.goal = goal;
            if (minimumInvestment) project.minimumInvestment = minimumInvestment;
            if (businessType) project.businessType = businessType;
            if (industry) project.industry = industry;
            if (projectType) project.projectType = projectType;
            if (establishedIn) project.establishedIn = establishedIn;
            if (investmentDurationMonths) project.investmentDurationMonths = investmentDurationMonths;
            if (annualReturn) project.annualReturn = annualReturn;
            if (riskGrade) project.riskGrade = riskGrade;
            if (titleVideoLink) project.titleVideoLink = titleVideoLink;
            if (rewardTier) project.rewardTier = rewardTier;
            if (status) project.status = status;

            if (req.files) {
                if (req.files['titleImage'] && req.files['titleImage'][0]) {
                    project.titleImage = req.files['titleImage'][0].path;
                }
                if (req.files['helperImages']) {
                    project.helperImages = req.files['helperImages'].map(file => file.path);
                }
            }

            await project.save({ session });
        });

        res.status(200).send({
            success: true,
            message: 'Project Updated Successfully'
        });

    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in updating project',
            error: error.message,
        });
    }
};

// Delete Project
export const deleteProject = async (req, res) => {
    try {
        const { id } = req.params;

        await withTransaction(async (session) => {
            // Soft Delete is better for financial records integrity, but user asked for standard delete.
            // Given it's a backend refactor for safer Ops:
            // If investments exist, we probably shouldn't HARD delete.
            // But following "No Logic Change" rule strictly, I will keep findByIdAndDelete logic but wrapped safely.
            // Ideally we should check if payments exist.

            const project = await Project.findById(id).session(session);
            if (!project) throw new Error('Project not found');

            await Project.findByIdAndDelete(id).session(session);
        });

        res.status(200).send({
            success: true,
            message: 'Project Deleted Successfully',
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error while deleting project',
            error: error.message,
        });
    }
};

// Invest in Project (Mock Payment)
export const investInProject = async (req, res) => {
    try {
        const { id } = req.params;
        const { amount } = req.body || {};
        const userID = req.user._id;

        if (!amount || Number(amount) <= 0) {
            return res.status(400).send({ success: false, message: 'Invalid investment amount' });
        }

        if (userID === 'static-admin-id') {
            return res.status(403).send({
                success: false,
                message: 'Static admin cannot perform investment actions.'
            });
        }

        if (!mongoose.Types.ObjectId.isValid(userID)) {
            return res.status(400).send({ success: false, message: 'Invalid User ID format' });
        }

        const result = await withTransaction(async (session) => {
            const project = await Project.findById(id).session(session);
            if (!project) throw new Error('Project not found');

            if (project.status !== 'active' && project.status !== 'funded') {
                throw new Error('Project is not accepting investments at this time');
            }

            const user = await User.findById(userID).session(session);
            if (!user) throw new Error('User not found');

            const { paymentMethod, mobileBankingType } = req.body || {};

            const tran_id = `TXN-INV-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

            // Create Pending Payment Record
            const payment = new Payment({
                userID: userID,
                projectID: project._id,
                projectName: project.title,
                investedAmount: toFixedNumber(amount),
                paymentMethod: paymentMethod || 'MobileBanking',
                mobileBankingType: mobileBankingType || 'none',
                rewardTier: project.rewardTier,
                remainingReturnableAmount: toFixedNumber(amount),
                transactionID: tran_id,
                userDetails: {
                    fullName: user.fullName || 'Unknown User',
                    email: user.email || 'unknown@example.com',
                    phone: user.phone || '0000000000'
                },
                status: 'pending',
                paymentType: 'Investment'
            });
            await payment.save({ session });

            // Initiate SSLCommerz Payment
            const host = process.env.API_URL || `${req.protocol}://${req.get('host')}`;
            const sslData = {
                amount: toFixedNumber(amount),
                tran_id: tran_id,
                success_url: `${host}/api/webhooks/payment/success?tran_id=${tran_id}`,
                fail_url: `${host}/api/webhooks/payment/fail?tran_id=${tran_id}`,
                cancel_url: `${host}/api/webhooks/payment/cancel?tran_id=${tran_id}`,
                ipn_url: `${host}/api/webhooks/payment/ipn`,
                cus_name: user.fullName,
                cus_email: user.email,
                cus_phone: user.phone,
                product_name: project.title
            };

            const sslResponse = await initiateSSLCommerzPayment(sslData);

            payment.sslSessionId = sslResponse.sessionkey;
            await payment.save({ session });

            return {
                url: sslResponse.GatewayPageURL,
                transactionID: tran_id
            };
        });

        res.status(200).send({
            success: true,
            message: 'Payment initiated successfully',
            ...result
        });

    } catch (error) {
        res.status(500).send({
            success: false,
            message: error.message || 'Error in investment processing'
        });
    }
};

// Rate Project / Add Comment
export const projectRating = async (req, res) => {
    try {
        const { id } = req.params;
        const { rating, comment } = req.body || {};
        const userID = req.user._id;

        await withTransaction(async (session) => {
            const project = await Project.findById(id).session(session);
            if (!project) throw new Error('Project not found');

            const existingRatingIdx = project.ratings.findIndex(r => r.userID.toString() === userID.toString());
            const existingCommentIdx = project.comments.findIndex(c => c.userID.toString() === userID.toString());

            if (existingRatingIdx !== -1 || existingCommentIdx !== -1) {
                throw new Error('You have already rated/commented on this project');
            }

            const user = await User.findById(userID).session(session);

            // Add Rating
            if (rating) {
                project.ratings.push({ userID, rating: Number(rating) });
                const total = project.ratings.reduce((acc, curr) => acc + curr.rating, 0);
                project.averageRating = toFixedNumber(total / project.ratings.length);
            }

            // Add Comment
            if (comment) {
                project.comments.push({
                    userID,
                    name: user ? user.fullName : 'Anonymous',
                    comment
                });
            }

            await project.save({ session });
        });

        // Fetch updated project to mock return of previous logic?
        // Actually "res.status(200).send({ project })" was used.
        const updatedProject = await Project.findById(id);

        res.status(200).send({
            success: true,
            message: 'Rating/Comment Added',
            project: updatedProject
        });

    } catch (error) {
        res.status(500).send({
            success: false,
            message: error.message || 'Error in rating project'
        });
    }
};

// Edit Comment
export const editComment = async (req, res) => {
    try {
        const { id } = req.params;
        const { comment } = req.body || {};
        const userID = req.user._id;

        await withTransaction(async (session) => {
            const project = await Project.findById(id).session(session);
            if (!project) throw new Error('Project not found');

            const commentIndex = project.comments.findIndex(c => c.userID.toString() === userID.toString());
            if (commentIndex === -1) throw new Error('Comment not found for this user');

            project.comments[commentIndex].comment = comment;
            await project.save({ session });
        });

        const updatedProject = await Project.findById(id);
        res.status(200).send({
            success: true,
            message: 'Comment Updated',
            project: updatedProject
        });

    } catch (error) {
        res.status(500).send({
            success: false,
            message: error.message || 'Error in updating comment'
        });
    }
};

// Delete Comment
export const deleteComment = async (req, res) => {
    try {
        const { projectId, commentId } = req.params;
        const userID = req.user._id;

        await withTransaction(async (session) => {
            const project = await Project.findById(projectId).session(session);
            if (!project) throw new Error('Project not found');

            const commentIndex = project.comments.findIndex(c => c._id.toString() === commentId.toString());
            if (commentIndex === -1) throw new Error('Comment not found');

            if (project.comments[commentIndex].userID.toString() !== userID.toString() && req.user.role !== 'admin') {
                throw new Error('Unauthorized to delete this comment');
            }

            project.comments.splice(commentIndex, 1);
            await project.save({ session });
        });

        // Previous logic returned project
        const updatedProject = await Project.findById(projectId);
        res.status(200).send({
            success: true,
            message: 'Comment Deleted Successfully',
            project: updatedProject
        });

    } catch (error) {
        res.status(500).send({
            success: false,
            message: error.message || 'Error in deleting comment'
        });
    }
};
