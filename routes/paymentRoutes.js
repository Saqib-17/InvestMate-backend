import express from 'express';
import { requireSignIn, isAdmin } from '../middleware/authMiddleware.js';
import { getAllPayments, getPaymentsByProject } from '../controllers/paymentController.js';

const router = express.Router();

/**
 * Payment Management (Admin)
 */
// Get all payments
router.get('/all', requireSignIn, isAdmin, getAllPayments);

// Get payments for a specific project
router.post('/project/:id', requireSignIn, isAdmin, getPaymentsByProject);

export default router;
