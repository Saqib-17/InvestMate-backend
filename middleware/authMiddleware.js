import JWT from 'jsonwebtoken';
import User from '../models/User.js';

// Protected Routes token base
export const requireSignIn = async (req, res, next) => {
    try {
        let token = req.headers.authorization;

        if (!token) {
            return res.status(401).send({
                success: false,
                message: 'No token provided. Please login.',
            });
        }

        // Handle Bearer prefix if present
        if (token.startsWith('Bearer ')) {
            token = token.split(' ')[1];
        }

        const decode = JWT.verify(token, process.env.JWT_SECRET);

        // Ensure _id exists even if token was generated with 'id'
        if (decode.id && !decode._id) {
            decode._id = decode.id;
        }

        req.user = decode;
        next();
    } catch (error) {
        let message = 'Unauthorized access';
        if (error.name === 'TokenExpiredError') {
            message = 'Session expired. Please login again.';
        } else if (error.name === 'JsonWebTokenError') {
            message = 'Invalid token. Please login again.';
        }
        res.status(401).send({
            success: false,
            message: message,
            error: error.message
        });
    }
};

// Admin access
export const isAdmin = async (req, res, next) => {
    try {
        if (!req.user) {
            return res.status(401).send({
                success: false,
                message: 'User context missing. Authentication required.',
            });
        }

        // Check for static admin
        if (req.user._id === 'static-admin-id') {
            return next();
        }

        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(401).send({
                success: false,
                message: 'User not found in database.',
            });
        }

        if (user.role !== 'admin') {
            return res.status(403).send({
                success: false,
                message: 'Unauthorized access, Admin only',
            });
        }

        next();
    } catch (error) {
        res.status(401).send({
            success: false,
            message: 'Error in admin verification',
            error: error.message,
        });
    }
};
