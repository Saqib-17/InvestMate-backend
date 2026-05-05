import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

/**
 * SSLCommerz Helper
 * Handles communication with SSLCommerz Sandbox API.
 */

const STORE_ID = process.env.SSLCOMMERZ_STORE_ID || 'testbox';
const STORE_PASSWORD = process.env.SSLCOMMERZ_STORE_PASSWORD || 'qwerty';
const IS_SANDBOX = process.env.SSLCOMMERZ_IS_SANDBOX === 'true' || true;

const BASE_URL = IS_SANDBOX
    ? 'https://sandbox.sslcommerz.com/gwprocess/v4/api.php'
    : 'https://securepay.sslcommerz.com/gwprocess/v4/api.php';

const VALIDATION_URL = IS_SANDBOX
    ? 'https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php'
    : 'https://securepay.sslcommerz.com/validator/api/validationserverAPI.php';

/**
 * Initiate Payment Session
 * @param {Object} data - Payment details (amount, tran_id, success_url, etc.)
 */
export const initiateSSLCommerzPayment = async (data) => {
    try {
        const formData = new URLSearchParams();
        formData.append('store_id', STORE_ID);
        formData.append('store_passwd', STORE_PASSWORD);
        formData.append('total_amount', data.amount);
        formData.append('currency', 'BDT');
        formData.append('tran_id', data.tran_id);
        formData.append('success_url', data.success_url);
        formData.append('fail_url', data.fail_url);
        formData.append('cancel_url', data.cancel_url);
        formData.append('ipn_url', data.ipn_url);
        formData.append('cus_name', data.cus_name || 'Customer');
        formData.append('cus_email', data.cus_email || 'customer@example.com');
        formData.append('cus_phone', data.cus_phone || '01700000000');
        formData.append('cus_add1', 'Dhaka');
        formData.append('cus_city', 'Dhaka');
        formData.append('cus_country', 'Bangladesh');
        formData.append('shipping_method', 'NO');
        formData.append('product_name', data.product_name || 'Investment');
        formData.append('product_category', 'Finance');
        formData.append('product_profile', 'general');

        const response = await axios.post(BASE_URL, formData);

        if (response.data && response.data.status === 'SUCCESS') {
            return {
                success: true,
                GatewayPageURL: response.data.GatewayPageURL,
                sessionkey: response.data.sessionkey
            };
        }

        throw new Error(response.data.failedreason || 'SSLCommerz session initiation failed');
    } catch (error) {
        console.error('[SSLCommerz Initiate Error]:', error.message);
        throw error;
    }
};

/**
 * Validate Payment
 * @param {string} val_id - Validation ID from SSLCommerz callback
 */
export const validateSSLCommerzPayment = async (val_id) => {
    try {
        const url = `${VALIDATION_URL}?val_id=${val_id}&store_id=${STORE_ID}&store_passwd=${STORE_PASSWORD}&format=json`;
        console.log(`[SSLCommerz] Validating with URL: ${url}`);
        const response = await axios.get(url);

        if (response.data && response.data.status === 'VALID' || response.data.status === 'AUTHENTICATED') {
            return {
                success: true,
                data: response.data
            };
        }

        return {
            success: false,
            message: response.data.error || 'Payment validation failed'
        };
    } catch (error) {
        console.error('[SSLCommerz Validate Error]:', error.message);
        throw error;
    }
};
