import express from 'express';
import { handlePaymentWebhook } from '../controllers/paymentWebhookController.js';

const router = express.Router();

/**
 * Payment Webhooks
 * Endpoint for receiving payment confirmations from gateways.
 */
// Payment Webhooks & Callbacks
router.post('/payment', handlePaymentWebhook);
router.post('/payment/success', handlePaymentWebhook);
router.post('/payment/fail', handlePaymentWebhook);
router.post('/payment/cancel', handlePaymentWebhook);
router.post('/payment/ipn', handlePaymentWebhook);

// Also support GET for redirects if needed
router.get('/payment/success', handlePaymentWebhook);
router.get('/payment/fail', handlePaymentWebhook);
router.get('/payment/cancel', handlePaymentWebhook);

export default router;
