import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: process.env.SMTP_PORT || 587,
    secure: false, // true for 465, false for other ports
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    },
});

export const sendEmail = async (to, subject, text, html) => {
    try {
        // Guard: Check if email credentials are configured
        if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
            console.warn(`[Email] Skipped: SMTP credentials (SMTP_USER/SMTP_PASS) are missing in .env`);
            return { success: false, message: 'Email skipped: Credentials missing' };
        }

        const info = await transporter.sendMail({
            from: `"InvestMate" <${process.env.SMTP_USER}>`,
            to,
            subject,
            text,
            html,
        });
        console.log(`[Email] Sent: ${info.messageId}`);
        return { success: true, messageId: info.messageId };
    } catch (error) {
        console.error(`[Email] Error: ${error.message}`);
        // Log instead of re-throwing to prevent breaking the caller (e.g. payment/distribution)
        return { success: false, error: error.message };
    }
};

export const templates = {
    investmentSuccess: (userName, amount, projectTitle) => ({
        subject: `Investment Confirmed: ${projectTitle}`,
        html: `
            <h1>Congratulations ${userName}!</h1>
            <p>Your investment of <strong>BDT ${amount}</strong> in <strong>${projectTitle}</strong> has been successfully confirmed.</p>
            <p>You can track your projected returns in your dashboard.</p>
            <br/>
            <p>Best regards,<br/>The InvestMate Team</p>
        `
    }),
    returnReceived: (userName, amount, projectTitle) => ({
        subject: `Distribution Received: ${projectTitle}`,
        html: `
            <h1>Payment Received!</h1>
            <p>Hello ${userName}, you have received a return distribution of <strong>BDT ${amount}</strong> from <strong>${projectTitle}</strong>.</p>
            <p>The funds have been added to your wallet balance.</p>
            <br/>
            <p>Best regards,<br/>The InvestMate Team</p>
        `
    })
};
