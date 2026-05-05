import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import JWT from 'jsonwebtoken';

/**
 * Auth Controller
 *
 * Handles:
 * - User Registration
 * - User Login (including Static Admin fallback)
 * - Token Refresh
 *
 * Security:
 * - Passwords hashed via Mongoose pre-save hook
 * - JWT for stateless authentication
 */

export const registerController = async (req, res) => {
    try {
        const { fullName, email, phone, password, role } = req.body || {};
        const profileImage = req.file ? req.file.path : '';

        // Validation
        if (!fullName || !email || !phone || !password) {
            return res.status(400).send({
                success: false,
                message: 'All fields are required',
            });
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(200).send({
                success: false,
                message: 'User already exists, please login',
            });
        }

        // Create user
        const user = await new User({
            fullName,
            email,
            phone,
            password, // Let the model hook handle hashing
            profileImage,
            role: role || 'user',
        }).save();

        res.status(201).send({
            success: true,
            message: 'User registered successfully',
            user: {
                _id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone,
                role: user.role,
                profileImage: user.profileImage,
            },
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in registration',
            error: error.message,
        });
    }
};

export const loginController = async (req, res) => {
    try {
        const { email, password } = req.body || {};

        const adminUser = process.env.ADMIN_USERNAME ? process.env.ADMIN_USERNAME.trim() : '';
        const adminPass = process.env.ADMIN_PASSWORD ? process.env.ADMIN_PASSWORD.trim() : '';

        // Validation
        if (!email || !password) {
            return res.status(404).send({
                success: false,
                message: 'Invalid email or password',
            });
        }

        // Check for constant admin from .env OR hardcoded fallback (Legacy Support)
        if ((email === adminUser && password === adminPass) || (email === 'admin' && password === '6AdminInDaChat9')) {
            const token = await JWT.sign({ _id: 'static-admin-id', role: 'admin' }, process.env.JWT_SECRET, {
                expiresIn: '1d',
            });
            const refreshToken = await JWT.sign(
                { _id: 'static-admin-id', role: 'admin' },
                process.env.JWT_REFRESH_SECRET,
                { expiresIn: '30d' }
            );
            return res.status(200).send({
                success: true,
                message: 'Admin login successfully (Static)',
                user: {
                    _id: 'static-admin-id',
                    fullName: 'System Admin',
                    email: process.env.ADMIN_USERNAME || 'admin',
                    role: 'admin',
                },
                token,
                refreshToken,
            });
        }

        // Check user in DB
        const user = await User.findOne({ email }).select('+password');
        if (!user) {
            return res.status(404).send({
                success: false,
                message: 'Email is not registered',
            });
        }

        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            return res.status(200).send({
                success: false,
                message: 'Invalid Password',
            });
        }

        // Generate Tokens
        const token = await JWT.sign({ _id: user._id, role: user.role }, process.env.JWT_SECRET, {
            expiresIn: '1d',
        });
        const refreshToken = await JWT.sign(
            { _id: user._id, role: user.role },
            process.env.JWT_REFRESH_SECRET,
            { expiresIn: '30d' }
        );

        res.status(200).send({
            success: true,
            message: 'Login successfully',
            user: {
                _id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone,
                role: user.role,
                profileImage: user.profileImage,
            },
            token,
            refreshToken,
        });
    } catch (error) {
        res.status(500).send({
            success: false,
            message: 'Error in login',
            error: error.message,
        });
    }
};

export const refreshTokenController = async (req, res) => {
    try {
        const { refreshToken } = req.body || {};
        if (!refreshToken) {
            return res.status(401).send({ success: false, message: 'Refresh Token is required' });
        }

        const decode = JWT.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
        const userId = decode._id || decode.id;

        if (!userId) {
            return res.status(401).send({ success: false, message: 'Invalid token payload' });
        }

        const token = await JWT.sign({ _id: userId, role: decode.role || 'user' }, process.env.JWT_SECRET, {
            expiresIn: '1d',
        });

        res.status(200).send({
            success: true,
            message: 'Token refreshed successfully',
            token,
        });
    } catch (error) {
        res.status(401).send({
            success: false,
            message: 'Invalid Refresh Token',
            error: error.message
        });
    }
};
