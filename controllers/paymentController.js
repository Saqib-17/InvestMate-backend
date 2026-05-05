import Payment from '../models/Payment.js';

/**
 * Payment Controller
 *
 * Handles:
 * - Admin view of all payments
 * - Project-specific payment history
 *
 * Note: Payment creation is handled atomically in projectController.
 */

// Get all payments (Admin)
export const getAllPayments = async (req, res) => {
    try {
        const payments = await Payment.find({}).sort({ createdAt: -1 });
        res.status(200).send({
            success: true,
            message: 'All Payments details fetched',
            count: payments.length,
            payments,
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in getting payments',
            error: error.message,
        });
    }
};

// Search payments by Project ID
export const getPaymentsByProject = async (req, res) => {
    try {
        const { id } = req.params;
        // req.params.id handles GET /project/:id
        // If route is POST, we might expect body, but standard REST usually uses GET params for filtering.
        // Assuming route /payment/project/:id based on context.

        const payments = await Payment.find({ projectID: id }).sort({ createdAt: -1 });

        res.status(200).send({
            success: true,
            message: `Payments for Project ${id} fetched`,
            count: payments.length,
            payments,
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in fetching project payments',
            error: error.message,
        });
    }
};
