import express from 'express';
import upload from '../middleware/uploadMiddleware.js';
import {
    registerController,
    loginController,
    refreshTokenController,
} from '../controllers/authController.js';

const router = express.Router();

/**
 * Authentication
 */
router.post('/register', upload.single('profileImage'), registerController);
router.post('/login', upload.none(), loginController);
router.post('/refresh-token', refreshTokenController);

export default router;
