import bcrypt from 'bcryptjs';

/**
 * Authentication Helper Utilities
 * 
 * Provides standard functions for password hashing and validation.
 * Useful if we want to extract logic from controllers/models in future.
 * Currently populated to ensure file validity.
 */

export const hashPassword = async (password) => {
    const salt = await bcrypt.genSalt(10);
    return await bcrypt.hash(password, salt);
};

export const comparePassword = async (password, hashedPassword) => {
    return await bcrypt.compare(password, hashedPassword);
};

export default {
    hashPassword,
    comparePassword
};
