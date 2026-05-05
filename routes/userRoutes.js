import express from 'express';
import { requireSignIn, isAdmin } from '../middleware/authMiddleware.js';
import upload from '../middleware/uploadMiddleware.js';
import {
    getAllUsersController,
    getUserByIdController,
    updateUserController,
    deleteUserController,
    getUserDashboardController
} from '../controllers/userController.js';

const router = express.Router();

/**
 * User Dashboard
 */
router.get('/dashboard', requireSignIn, getUserDashboardController);

/**
 * User Management
 */
// Get all users (Admin)
router.get('/get-all-users', requireSignIn, isAdmin, getAllUsersController);

// Get single user
router.get('/get-user/:id', requireSignIn, getUserByIdController);

// Update user
router.put(
    '/update-user/:id',
    requireSignIn,
    upload.single('profileImage'),
    updateUserController
);

// Delete user
router.delete('/delete-user/:id', requireSignIn, deleteUserController);

export default router;
