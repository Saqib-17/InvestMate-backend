import express from 'express';
import { requireSignIn, isAdmin } from '../middleware/authMiddleware.js';
import {
    getCloudinaryStats,
    getDetailedCloudinaryStats,
    deleteCloudinaryAsset,
    distributeReturn,
    getProjectDashboard,
    getProjectPayments,
    getProjectReturnBatches,
    getAdminDashboard,
    bulkProjectClosure,
    getOrphanedSessions
} from '../controllers/adminController.js';

const router = express.Router();

/**
 * Admin Dashboard & Analytics
 */
router.get('/dashboard', requireSignIn, isAdmin, getAdminDashboard);

/**
 * Cloudinary Stats & Management
 */
router.get('/cloudinary-stats', requireSignIn, isAdmin, getCloudinaryStats);
router.get('/detailed-stats', requireSignIn, isAdmin, getDetailedCloudinaryStats);
// Alias for flexibility (POST often used for filtered stats in some architectures)
router.post('/detailed-stats', requireSignIn, isAdmin, getDetailedCloudinaryStats);
router.delete('/asset/:public_id', requireSignIn, isAdmin, deleteCloudinaryAsset);

/**
 * Project & Financial Management
 */
router.post('/return-distribute', requireSignIn, isAdmin, distributeReturn);
router.post('/bulk-project-closure', requireSignIn, isAdmin, bulkProjectClosure);
router.get('/project-dashboard/:projectId', requireSignIn, isAdmin, getProjectDashboard);
router.post('/payment-project/:projectId', requireSignIn, isAdmin, getProjectPayments);
router.get('/return-batches/:projectId', requireSignIn, isAdmin, getProjectReturnBatches);
router.get('/orphaned-sessions', requireSignIn, isAdmin, getOrphanedSessions);

// Health Check
router.get('/test', (req, res) => {
    res.status(200).json({ message: 'adminRoutes.js working' });
});

export default router;
