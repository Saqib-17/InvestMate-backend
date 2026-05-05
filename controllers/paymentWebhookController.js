import Payment from '../models/Payment.js';
import User from '../models/User.js';
import withTransaction from '../helpers/transactionHelper.js';
import { validateSSLCommerzPayment } from '../helpers/sslCommerzHelper.js';
import { finalizeInvestment } from '../services/investmentService.js';
import { finalizeReturnDistribution } from '../services/distributionService.js';

/**
 * Handle Payment Webhooks / Callbacks from SSLCommerz
 * This verifies the payment and triggers the appropriate service atomically.
 * Optimized for success, fail, and cancel redirects.
 */
export const handlePaymentWebhook = async (req, res) => {
    try {
        // Merge body and query to handle both POST form-data and GET redirects/callbacks
        console.log(`[SSL-Webhook] RAW BODY:`, req.body);
        console.log(`[SSL-Webhook] RAW QUERY:`, req.query);

        const payload = { ...req.query, ...req.body };
        const { tran_id, status, val_id } = payload || {};
        const isSandbox = process.env.SSLCOMMERZ_IS_SANDBOX === 'true';

        if (!tran_id || (!status && !isSandbox)) {
            const reason = !tran_id ? 'Missing tran_id' : 'Missing status';
            console.warn(`[SSL-Webhook] ${reason}. Payload Keys: ${Object.keys(payload)}`);
            return res.status(400).send({ success: false, message: `Invalid payment payload: ${reason}` });
        }

        const payment = await Payment.findOne({ transactionID: tran_id });
        if (!payment) {
            console.error(`[SSL-Webhook] Payment not found for TransId: ${tran_id}`);
            return res.status(404).send({ success: false, message: 'Payment record not found' });
        }

        // Idempotency: If already confirmed, don't re-process
       if (payment.status === 'confirmed' || payment.status === 'completed') {
            console.log(`[SSL-Webhook] Already processed TransId: ${tran_id}`);
            // Redirect anyway for frontend consistency
            const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
            const redirectUrl = payment.paymentType === 'Investment'
                ? `${frontendUrl}/projects/${payment.projectID}?invest_success=true&tran_id=${tran_id}`
                : `${frontendUrl}/admin/projects/${payment.projectID}/projectDetail?distribute_success=true&tran_id=${tran_id}`;

            if (req.method === 'POST') {
                return res.status(200).send(`<html><body><script>window.location.href="${redirectUrl}";</script></body></html>`);
            }
            return res.redirect(redirectUrl);
        }

        // AUTO-SUCCESS LOGIC FOR SANDBOX
        const effectivelySuccess = (status === 'VALID' || status === 'SUCCESS' || isSandbox);

        if (effectivelySuccess) {
            // 1. Verify with SSLCommerz Gateway (SKIP ENTIRELY IN SANDBOX)
            if (!isSandbox) {
                if (!val_id) {
                    console.warn(`[SSL-Webhook] Missing val_id for TransId: ${tran_id}`);
                    return res.status(400).send({ success: false, message: 'Payment validation ID (val_id) is missing' });
                }
                const validation = await validateSSLCommerzPayment(val_id);
                if (!validation.success) {
                    payment.status = 'failed';
                    await payment.save();
                    return res.status(400).send({ success: false, message: 'Payment verification failed' });
                }
            } else {
                console.log(`[SSL-Webhook] Sandbox Bypass: Skipping external validation for TransId: ${tran_id}`);
            }

            // 2. Transact based on Payment Type
            await withTransaction(async (session) => {
                if (payment.paymentType === 'Investment') {
                    await finalizeInvestment(payment._id, session);
                } else if (payment.paymentType === 'Return') {
                    await finalizeReturnDistribution(payment._id, session);
                }
            });

            console.log(`[SSL-Webhook] Successfully confirmed ${payment.paymentType} payment: ${tran_id}`);

            // Redirect or Send Response (Use query params to trigger success alerts on landing)
            const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
            const redirectUrl = payment.paymentType === 'Investment'
                ? `${frontendUrl}/projects/${payment.projectID}?invest_success=true&tran_id=${tran_id}`
                : `${frontendUrl}/admin/projects/${payment.projectID}?distribute_success=true&tran_id=${tran_id}`;

            if (req.method === 'POST') {
                return res.status(200).send(`<html><body><script>window.location.href="${redirectUrl}";</script></body></html>`);
            }
            return res.redirect(redirectUrl);

        } else if (status === 'FAILED') {
            payment.status = 'failed';
            await payment.save();
            // Redirect to fail page
        } else if (status === 'CANCELLED') {
            payment.status = 'cancelled';
            await payment.save();
            // Redirect to cancel page
        }

        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        res.redirect(`${frontendUrl}/payment/status?status=${status}&tran_id=${tran_id}`);

    } catch (error) {
        console.error('[SSL-Webhook Error]:', error.message);
        console.error('[SSL-Webhook Stack]:', error.stack);
        res.status(500).send({
            success: false,
            message: `Internal server error: ${error.message}`
        });
    }
};
